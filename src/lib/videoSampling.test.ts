import { describe, expect, it } from 'vitest';
import {
  buildSamplingPlan,
  DEFAULT_SAMPLING_CONFIG,
} from './videoSampling';
import { analyzeSquatVideo } from './pose';

describe('Adaptive video frame sampling', () => {
  it('uses an initial target in the 6-8 FPS range and a 120-150 frame budget', () => {
    expect(DEFAULT_SAMPLING_CONFIG.targetFps).toBeGreaterThanOrEqual(6);
    expect(DEFAULT_SAMPLING_CONFIG.targetFps).toBeLessThanOrEqual(8);
    expect(DEFAULT_SAMPLING_CONFIG.maxFrames).toBeGreaterThanOrEqual(120);
    expect(DEFAULT_SAMPLING_CONFIG.maxFrames).toBeLessThanOrEqual(150);
  });

  it.each([
    { duration: 2, expectedMinFps: 6 },
    { duration: 5, expectedMinFps: 6 },
    { duration: 10, expectedMinFps: 6 },
  ])('samples $duration-second clip at full target FPS', ({ duration, expectedMinFps }) => {
    const plan = buildSamplingPlan(duration);
    expect(plan.frameCount).toBe(Math.round(duration * DEFAULT_SAMPLING_CONFIG.targetFps));
    expect(plan.frameCount).toBeLessThanOrEqual(DEFAULT_SAMPLING_CONFIG.maxFrames);
    expect(plan.effectiveFps).toBeGreaterThanOrEqual(expectedMinFps);
    expect(plan.effectiveFps).toBeCloseTo(plan.frameCount / duration, 6);
  });

  it.each([20, 30])('caps %i-second clip within maxFrames budget and computes reduced effectiveFps', (duration) => {
    const plan = buildSamplingPlan(duration);
    expect(plan.frameCount).toBe(DEFAULT_SAMPLING_CONFIG.maxFrames);
    expect(plan.effectiveFps).toBeCloseTo(
      DEFAULT_SAMPLING_CONFIG.maxFrames / duration,
      6,
    );
    expect(plan.effectiveFps).toBeLessThan(DEFAULT_SAMPLING_CONFIG.targetFps);
    expect(plan.effectiveFps).toBeGreaterThan(2);
  });

  it('handles very short clips without duplicate timestamps or out-of-bounds seeks', () => {
    for (const duration of [0.3, 0.1, 0.02]) {
      const plan = buildSamplingPlan(duration);
      expect(plan.frameCount).toBeGreaterThanOrEqual(1);
      expect(plan.timestamps.length).toBe(plan.frameCount);

      for (let i = 0; i < plan.timestamps.length; i++) {
        const t = plan.timestamps[i];
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThan(duration);
        if (i > 0) {
          expect(t).toBeGreaterThan(plan.timestamps[i - 1]);
          // Ensure millisecond-level uniqueness for MediaPipe VIDEO mode
          expect(Math.round(t * 1000)).toBeGreaterThan(
            Math.round(plan.timestamps[i - 1] * 1000),
          );
        }
      }
    }
  });

  it('produces strictly increasing, duplicate-free timestamps across standard durations', () => {
    for (const duration of [2, 5, 10, 20, 30]) {
      const plan = buildSamplingPlan(duration);
      const unique = new Set(plan.timestamps);
      expect(unique.size).toBe(plan.timestamps.length);

      for (let i = 1; i < plan.timestamps.length; i++) {
        expect(plan.timestamps[i]).toBeGreaterThan(plan.timestamps[i - 1]);
      }
      expect(plan.timestamps[0]).toBeGreaterThanOrEqual(0.05);
      expect(plan.timestamps[plan.timestamps.length - 1]).toBeLessThanOrEqual(
        duration - 0.05,
      );
    }
  });

  it('rejects non-positive or non-finite durations', () => {
    for (const bad of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => buildSamplingPlan(bad)).toThrow();
    }
  });

  it('supports immediate AbortSignal cancellation in analyzeSquatVideo', async () => {
    const controller = new AbortController();
    controller.abort();
    const dummy = new File([''], 'clip.mp4', { type: 'video/mp4' });
    await expect(
      analyzeSquatVideo(dummy, () => {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
