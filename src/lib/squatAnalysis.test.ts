import { describe, expect, it } from 'vitest';
import { analyzeSquatVideo } from './pose';
import {
  buildPoseReport,
  calculateJointAngle,
  computeAnalysisDimensions,
  countSquatReps,
  DEFAULT_SQUAT_REP_CONFIG,
  extractFrameMetrics,
  selectVisibleSide,
  type FrameMetric,
  type PoseLandmarkPoint,
} from './squatAnalysis';

/**
 * Helper to build a 33-landmark MediaPipe-shaped array with defaults.
 */
function makeLandmarks(
  overrides: Partial<Record<number, Partial<PoseLandmarkPoint>>> = {},
): PoseLandmarkPoint[] {
  const base: PoseLandmarkPoint[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.9,
  }));
  for (const [idxStr, patch] of Object.entries(overrides)) {
    const idx = Number(idxStr);
    if (patch) {
      base[idx] = { ...base[idx], ...patch };
    }
  }
  return base;
}

/**
 * Helper to synthesize a side-view pose on the left side (11, 23, 25, 27)
 * from normalized coordinates for shoulder, hip, knee, ankle.
 */
function makeLeftSidePose(
  shoulder: { x: number; y: number; visibility?: number },
  hip: { x: number; y: number; visibility?: number },
  knee: { x: number; y: number; visibility?: number },
  ankle: { x: number; y: number; visibility?: number },
): PoseLandmarkPoint[] {
  return makeLandmarks({
    11: { x: shoulder.x, y: shoulder.y, visibility: shoulder.visibility ?? 0.95 },
    23: { x: hip.x, y: hip.y, visibility: hip.visibility ?? 0.95 },
    25: { x: knee.x, y: knee.y, visibility: knee.visibility ?? 0.95 },
    27: { x: ankle.x, y: ankle.y, visibility: ankle.visibility ?? 0.95 },
    // Make right side lower visibility so left side is chosen
    12: { visibility: 0.2 },
    24: { visibility: 0.2 },
    26: { visibility: 0.2 },
    28: { visibility: 0.2 },
  });
}

describe('Characterization tests — existing behavior', () => {
  describe('computeAnalysisDimensions', () => {
    it('scales landscape 1920x1080 down to 640x360', () => {
      expect(computeAnalysisDimensions(1920, 1080)).toEqual({
        width: 640,
        height: 360,
      });
    });

    it('scales portrait 1080x1920 down to 360x640', () => {
      expect(computeAnalysisDimensions(1080, 1920)).toEqual({
        width: 360,
        height: 640,
      });
    });

    it('does not upscale small 480x360 video', () => {
      expect(computeAnalysisDimensions(480, 360)).toEqual({
        width: 480,
        height: 360,
      });
    });
  });

  describe('selectVisibleSide', () => {
    it('chooses left side (11,23,25,27) when left hip visibility exceeds right hip visibility', () => {
      const lm = makeLandmarks({
        23: { visibility: 0.9 },
        24: { visibility: 0.4 },
      });
      expect(selectVisibleSide(lm)).toEqual({
        shoulder: 11,
        hip: 23,
        knee: 25,
        ankle: 27,
      });
    });

    it('chooses right side (12,24,26,28) when right hip visibility exceeds left hip visibility', () => {
      const lm = makeLandmarks({
        23: { visibility: 0.3 },
        24: { visibility: 0.85 },
      });
      expect(selectVisibleSide(lm)).toEqual({
        shoulder: 12,
        hip: 24,
        knee: 26,
        ankle: 28,
      });
    });
  });

  describe('extractFrameMetrics', () => {
    it('computes knee angle and torso angle in pixel coordinates when all 4 landmarks have visibility > 0.35', () => {
      // Vertical standing pose: shoulder(0.5, 0.2), hip(0.5, 0.5), knee(0.5, 0.75), ankle(0.5, 0.95)
      const lm = makeLeftSidePose(
        { x: 0.5, y: 0.2 },
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.75 },
        { x: 0.5, y: 0.95 },
      );
      const metrics = extractFrameMetrics(lm, 640, 360);
      expect(metrics.knee).toBeCloseTo(180, 5);
      expect(metrics.torso).toBeCloseTo(0, 5);
    });

    it('returns null angles when any selected-side landmark has visibility <= 0.35', () => {
      const lm = makeLeftSidePose(
        { x: 0.5, y: 0.2, visibility: 0.9 },
        { x: 0.5, y: 0.5, visibility: 0.9 },
        { x: 0.5, y: 0.75, visibility: 0.35 }, // boundary: strictly > 0.35 required
        { x: 0.5, y: 0.95, visibility: 0.9 },
      );
      expect(extractFrameMetrics(lm, 640, 360)).toEqual({
        knee: null,
        torso: null,
      });
    });
  });

  describe('countSquatReps (existing threshold behavior, not biomechanically validated)', () => {
    it('counts 1 rep for standing -> <135 -> <110 -> >155 sequence', () => {
      const frames: FrameMetric[] = [
        { time: 0.5, knee: 170, torso: 5 },
        { time: 1.0, knee: 130, torso: 15 },
        { time: 1.5, knee: 95, torso: 25 },
        { time: 2.0, knee: 160, torso: 8 },
      ];
      expect(countSquatReps(frames)).toBe(1);
    });

    it('skips null frames without resetting phase', () => {
      const frames: FrameMetric[] = [
        { time: 0.5, knee: 170, torso: 5 },
        { time: 1.0, knee: 130, torso: 15 },
        { time: 1.5, knee: null, torso: null },
        { time: 2.0, knee: 100, torso: 25 },
        { time: 2.5, knee: null, torso: null },
        { time: 3.0, knee: 165, torso: 5 },
      ];
      expect(countSquatReps(frames)).toBe(1);
    });

    it('counts 0 reps when knee never drops below 110', () => {
      const frames: FrameMetric[] = [
        { time: 0.5, knee: 175, torso: 5 },
        { time: 1.0, knee: 120, torso: 15 },
        { time: 1.5, knee: 170, torso: 5 },
      ];
      expect(countSquatReps(frames)).toBe(0);
    });
  });

  describe('buildPoseReport', () => {
    it('produces exact PoseReport fields and notes for a successful 1-rep sequence', () => {
      const values: FrameMetric[] = [
        { time: 0.5, knee: 170, torso: 5 },
        { time: 1.0, knee: 130, torso: 15 },
        { time: 1.5, knee: 90, torso: 25 },
        { time: 2.0, knee: 160, torso: 10 },
      ];
      const report = buildPoseReport(values, 4);
      expect(report.framesChecked).toBe(4);
      expect(report.detectedFrames).toBe(4);
      expect(report.detectionRate).toBe(1);
      expect(report.repCount).toBe(1);
      expect(report.minKneeAngle).toBe(90);
      expect(report.meanKneeAngle).toBeCloseTo(137.5, 5);
      expect(report.meanTorsoAngle).toBeCloseTo(13.75, 5);
      expect(report.timestamps).toEqual([
        { time: 0.5, knee: 170 },
        { time: 1.0, knee: 130 },
        { time: 1.5, knee: 90 },
        { time: 2.0, knee: 160 },
      ]);
      expect(report.notes).toEqual([
        'Detected approximately 1 squat cycle from the sampled knee-angle pattern.',
        'Observed knee angle range: 90° to 170°. This is a geometric observation, not a form score.',
        'A pose was detected consistently in most sampled frames.',
      ]);
    });

    it('emits low-visibility and zero-rep notes when detectionRate < 0.55', () => {
      const values: FrameMetric[] = [
        { time: 0.5, knee: null, torso: null },
        { time: 1.0, knee: null, torso: null },
        { time: 1.5, knee: null, torso: null },
        { time: 2.0, knee: 170, torso: 5 },
      ];
      const report = buildPoseReport(values, 4);
      expect(report.detectionRate).toBe(0.25);
      expect(report.repCount).toBe(0);
      expect(report.notes).toContain(
        'Pose landmarks were visible in fewer than 55% of sampled frames. Improve lighting and keep your full body in view.',
      );
      expect(report.notes).toContain(
        'No complete squat cycle was confidently detected in the sampled frames. Try a longer clip with a clear standing start and finish.',
      );
    });
  });
});

describe('Mathematical edge-case tests', () => {
  it('computes 90 degrees for perpendicular vectors', () => {
    expect(
      calculateJointAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }),
    ).toBeCloseTo(90, 6);
  });

  it('computes 0 degrees for overlapping ray directions', () => {
    expect(
      calculateJointAngle({ x: 2, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }),
    ).toBeCloseTo(0, 6);
  });

  it('computes 180 degrees for collinear opposite rays', () => {
    expect(
      calculateJointAngle({ x: -3, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 }),
    ).toBeCloseTo(180, 6);
  });

  it('returns null when a joint coincides with an adjacent landmark (zero-length vector)', () => {
    expect(
      calculateJointAngle({ x: 10, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 20 }),
    ).toBeNull();
  });

  it('accounts for non-square aspect ratio when computing 2D angles from normalized landmarks', () => {
    // 45-degree angle in pixel space on 640x360 requires scaling x by 640 and y by 360
    const lm = makeLeftSidePose(
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.2 },
      { x: 0.5, y: 0.5 },
      { x: 0.5 + 100 / 640, y: 0.5 - 100 / 360 },
    );
    const metrics = extractFrameMetrics(lm, 640, 360);
    expect(metrics.knee).toBeCloseTo(45, 4);
  });
});

describe('Synthetic landmark sequences (existing-behavior baseline)', () => {
  it('tracks a clean 2-rep synthetic landmark sequence', () => {
    const sequence: PoseLandmarkPoint[][] = [
      // Rep 1: standing -> descending -> bottom -> standing
      makeLeftSidePose({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.75 }, { x: 0.5, y: 0.95 }),
      makeLeftSidePose({ x: 0.52, y: 0.25 }, { x: 0.46, y: 0.55 }, { x: 0.56, y: 0.75 }, { x: 0.5, y: 0.95 }),
      makeLeftSidePose({ x: 0.54, y: 0.35 }, { x: 0.4, y: 0.7 }, { x: 0.6, y: 0.72 }, { x: 0.5, y: 0.95 }),
      makeLeftSidePose({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.75 }, { x: 0.5, y: 0.95 }),
      // Rep 2: descending -> bottom -> standing
      makeLeftSidePose({ x: 0.52, y: 0.25 }, { x: 0.46, y: 0.55 }, { x: 0.56, y: 0.75 }, { x: 0.5, y: 0.95 }),
      makeLeftSidePose({ x: 0.54, y: 0.35 }, { x: 0.4, y: 0.7 }, { x: 0.6, y: 0.72 }, { x: 0.5, y: 0.95 }),
      makeLeftSidePose({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.75 }, { x: 0.5, y: 0.95 }),
    ];

    const frameMetrics: FrameMetric[] = sequence.map((lm, i) => ({
      time: (i + 1) * 0.5,
      ...extractFrameMetrics(lm, 640, 360),
    }));

    const report = buildPoseReport(frameMetrics, frameMetrics.length);
    expect(report.repCount).toBe(2);
    expect(report.detectionRate).toBe(1);
  });

  it('produces 0 reps on a standing-only clip (false-positive baseline)', () => {
    const standing = makeLeftSidePose(
      { x: 0.5, y: 0.2 },
      { x: 0.5, y: 0.5 },
      { x: 0.5, y: 0.75 },
      { x: 0.5, y: 0.95 },
    );
    const frameMetrics: FrameMetric[] = Array.from({ length: 6 }, (_, i) => ({
      time: (i + 1) * 0.5,
      ...extractFrameMetrics(standing, 640, 360),
    }));

    const report = buildPoseReport(frameMetrics, frameMetrics.length);
    expect(report.repCount).toBe(0);
    expect(report.minKneeAngle).toBeCloseTo(180, 5);
  });
});

describe('Phase 3: Hysteresis & confidence-aware squat state machine (biomechanical/behavioral guards)', () => {
  it('exposes configurable threshold defaults without claiming universal biomechanical validity', () => {
    expect(DEFAULT_SQUAT_REP_CONFIG.descentEnterDeg).toBe(135);
    expect(DEFAULT_SQUAT_REP_CONFIG.bottomEnterDeg).toBe(110);
    expect(DEFAULT_SQUAT_REP_CONFIG.standingCompleteDeg).toBe(155);
    expect(DEFAULT_SQUAT_REP_CONFIG.bottomExitDeg).toBeGreaterThan(
      DEFAULT_SQUAT_REP_CONFIG.bottomEnterDeg,
    );
    expect(DEFAULT_SQUAT_REP_CONFIG.standingReturnDeg).toBeGreaterThan(
      DEFAULT_SQUAT_REP_CONFIG.descentEnterDeg,
    );
  });

  it('counts one complete squat with explicit ascending phase', () => {
    const frames: FrameMetric[] = [
      { time: 0.2, knee: 172, torso: 5 },
      { time: 0.4, knee: 145, torso: 10 },
      { time: 0.6, knee: 125, torso: 18 },
      { time: 0.8, knee: 95, torso: 26 },
      { time: 1.0, knee: 130, torso: 16 },
      { time: 1.2, knee: 168, torso: 6 },
    ];
    expect(countSquatReps(frames)).toBe(1);
  });

  it('counts multiple consecutive squats accurately', () => {
    const rep = [172, 132, 95, 130, 168];
    const frames: FrameMetric[] = [...rep, ...rep, ...rep].map((knee, i) => ({
      time: (i + 1) * 0.3,
      knee,
      torso: 15,
    }));
    expect(countSquatReps(frames)).toBe(3);
  });

  it('rejects shallow squats that do not reach bottom threshold', () => {
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 175, torso: 5 },
      { time: 1.0, knee: 132, torso: 12 },
      { time: 1.5, knee: 118, torso: 15 },
      { time: 2.0, knee: 135, torso: 12 },
      { time: 2.5, knee: 170, torso: 5 },
    ];
    expect(countSquatReps(frames)).toBe(0);
  });

  it('rejects partial/incomplete repetitions that end before returning to standing', () => {
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 170, torso: 5 },
      { time: 1.0, knee: 130, torso: 15 },
      { time: 1.5, knee: 95, torso: 25 },
      { time: 2.0, knee: 135, torso: 15 }, // still ascending when clip ends
    ];
    expect(countSquatReps(frames)).toBe(0);
  });

  it('rejects standing without movement', () => {
    const frames: FrameMetric[] = [174, 176, 173, 175, 177].map((knee, i) => ({
      time: (i + 1) * 0.5,
      knee,
      torso: 4,
    }));
    expect(countSquatReps(frames)).toBe(0);
  });

  it('rejects walking-like knee movements', () => {
    const frames: FrameMetric[] = [168, 145, 165, 138, 170, 142, 166].map((knee, i) => ({
      time: (i + 1) * 0.25,
      knee,
      torso: 6,
    }));
    expect(countSquatReps(frames)).toBe(0);
  });

  it('prevents double counting when oscillating around bottom and ascent thresholds', () => {
    const frames: FrameMetric[] = [
      { time: 0.2, knee: 170, torso: 5 },
      { time: 0.4, knee: 130, torso: 15 },
      { time: 0.6, knee: 108, torso: 22 }, // enters bottom
      { time: 0.8, knee: 114, torso: 21 }, // oscillation within hysteresis (< bottomExitDeg)
      { time: 1.0, knee: 106, torso: 23 },
      { time: 1.2, knee: 126, torso: 18 }, // enters ascending
      { time: 1.4, knee: 118, torso: 20 }, // dips back before standing
      { time: 1.6, knee: 132, torso: 15 },
      { time: 1.8, knee: 162, torso: 6 }, // completes 1 rep
    ];
    expect(countSquatReps(frames)).toBe(1);
  });

  it('rejects small-excursion oscillation around bottom threshold when starting from bent-knee stance', () => {
    // Starts at 132° (bent) and dips to 105° -> 156°: excursion is only 27° (< minExcursionDeg 40°)
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 132, torso: 12 },
      { time: 1.0, knee: 105, torso: 18 },
      { time: 1.5, knee: 156, torso: 8 },
    ];
    expect(countSquatReps(frames)).toBe(0);
  });

  it('counts fast repetitions sampled at 2 FPS when excursion and thresholds are met', () => {
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 172, torso: 5 },
      { time: 1.0, knee: 128, torso: 18 },
      { time: 1.5, knee: 92, torso: 25 },
      { time: 2.0, knee: 162, torso: 6 },
    ];
    expect(countSquatReps(frames)).toBe(1);
  });

  it('tolerates brief dropped frames (<= 2 consecutive nulls) mid-rep', () => {
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 172, torso: 5 },
      { time: 1.0, knee: 130, torso: 15 },
      { time: 1.5, knee: 95, torso: 25 },
      { time: 2.0, knee: null, torso: null },
      { time: 2.5, knee: null, torso: null },
      { time: 3.0, knee: 165, torso: 6 },
    ];
    expect(countSquatReps(frames)).toBe(1);
  });

  it('resets state on extended missing-frame gaps (>= 3 consecutive nulls) to prevent phantom stitching', () => {
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 172, torso: 5 },
      { time: 1.0, knee: 130, torso: 15 },
      { time: 1.5, knee: 95, torso: 25 },
      { time: 2.0, knee: null, torso: null },
      { time: 2.5, knee: null, torso: null },
      { time: 3.0, knee: null, torso: null },
      { time: 3.5, knee: 168, torso: 6 },
    ];
    expect(countSquatReps(frames)).toBe(0);
  });

  it('does not count a rep when bottom frames are missing (insufficient evidence)', () => {
    const frames: FrameMetric[] = [
      { time: 0.5, knee: 170, torso: 5 },
      { time: 1.0, knee: 130, torso: 15 },
      { time: 1.5, knee: null, torso: null },
      { time: 2.0, knee: null, torso: null },
      { time: 2.5, knee: 135, torso: 15 },
      { time: 3.0, knee: 168, torso: 6 },
    ];
    expect(countSquatReps(frames)).toBe(0);
  });

  it('rejects low-confidence landmarks in extractFrameMetrics and avoids counting reps', () => {
    const lowConfidenceBottom = makeLeftSidePose(
      { x: 0.54, y: 0.35, visibility: 0.2 },
      { x: 0.4, y: 0.7, visibility: 0.9 },
      { x: 0.6, y: 0.72, visibility: 0.9 },
      { x: 0.5, y: 0.95, visibility: 0.9 },
    );
    const standing = makeLeftSidePose(
      { x: 0.5, y: 0.2 },
      { x: 0.5, y: 0.5 },
      { x: 0.5, y: 0.75 },
      { x: 0.5, y: 0.95 },
    );
    const descending = makeLeftSidePose(
      { x: 0.52, y: 0.25 },
      { x: 0.46, y: 0.55 },
      { x: 0.56, y: 0.75 },
      { x: 0.5, y: 0.95 },
    );

    const frameMetrics: FrameMetric[] = [standing, descending, lowConfidenceBottom, standing].map(
      (lm, i) => ({
        time: (i + 1) * 0.5,
        ...extractFrameMetrics(lm, 640, 360),
      }),
    );

    const report = buildPoseReport(frameMetrics, frameMetrics.length);
    expect(report.detectedFrames).toBe(3);
    expect(report.repCount).toBe(0);
  });

  it('enforces configurable bottom dwell when minBottomFrames > 1', () => {
    const singleBottomFrame: FrameMetric[] = [
      { time: 0.2, knee: 172, torso: 5 },
      { time: 0.4, knee: 130, torso: 15 },
      { time: 0.6, knee: 95, torso: 25 },
      { time: 0.8, knee: 165, torso: 6 },
    ];
    expect(countSquatReps(singleBottomFrame, { minBottomFrames: 2 })).toBe(0);

    const twoBottomFrames: FrameMetric[] = [
      { time: 0.2, knee: 172, torso: 5 },
      { time: 0.4, knee: 130, torso: 15 },
      { time: 0.6, knee: 95, torso: 25 },
      { time: 0.8, knee: 98, torso: 25 },
      { time: 1.0, knee: 165, torso: 6 },
    ];
    expect(countSquatReps(twoBottomFrames, { minBottomFrames: 2 })).toBe(1);
  });

  it('prevents descent reset on minor oscillation around 135 deg', () => {
    const frames: FrameMetric[] = [
      { time: 0.2, knee: 172, torso: 5 },
      { time: 0.4, knee: 132, torso: 14 }, // enters descending
      { time: 0.6, knee: 140, torso: 12 }, // stays descending (< standingReturnDeg 150)
      { time: 0.8, knee: 128, torso: 16 },
      { time: 1.0, knee: 96, torso: 24 },
      { time: 1.2, knee: 162, torso: 6 },
    ];
    expect(countSquatReps(frames)).toBe(1);
  });

  it('rejects interrupted/cancelled analysis via AbortSignal with AbortError', async () => {
    const controller = new AbortController();
    controller.abort();
    const dummyFile = new File([''], 'squat.mp4', { type: 'video/mp4' });
    await expect(
      analyzeSquatVideo(dummyFile, () => {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
