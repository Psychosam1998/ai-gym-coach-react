export interface SamplingConfig {
  /** Desired sampling frequency (frames per second) for short/medium clips. */
  targetFps: number;
  /** Upper bound on sampled frames per clip to keep CPU/GPU and memory bounded. */
  maxFrames: number;
  /** Minimum frames to attempt when clip duration permits distinct timestamps. */
  minFrames: number;
  /** Margin (seconds) avoided at the very start/end of the video when seeking. */
  edgeMarginSec: number;
}

export interface SamplingPlan {
  durationSeconds: number;
  targetFps: number;
  effectiveFps: number;
  frameCount: number;
  timestamps: number[];
}

export const DEFAULT_SAMPLING_CONFIG: SamplingConfig = {
  targetFps: 8,
  maxFrames: 140,
  minFrames: 4,
  edgeMarginSec: 0.05,
};

/**
 * Build a deterministic, chronologically ordered, duplicate-free frame
 * sampling schedule bounded by `maxFrames`.
 */
export function buildSamplingPlan(
  durationSeconds: number,
  config: Partial<SamplingConfig> = {},
): SamplingPlan {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('The selected video has no valid duration.');
  }

  const cfg: SamplingConfig = { ...DEFAULT_SAMPLING_CONFIG, ...config };
  const margin = Math.min(cfg.edgeMarginSec, durationSeconds * 0.1);
  const start = margin;
  const end = durationSeconds - margin;
  const span = Math.max(0, end - start);

  const desired = Math.round(durationSeconds * cfg.targetFps);
  const clamped = Math.max(cfg.minFrames, Math.min(cfg.maxFrames, desired));

  // Ensure enough millisecond separation so MediaPipe VIDEO timestamps stay strictly increasing.
  const maxDistinctMsFrames = Math.max(1, Math.floor(span * 1000) + 1);
  const frameCount = Math.min(clamped, maxDistinctMsFrames);

  const timestamps: number[] = [];
  if (frameCount === 1) {
    timestamps.push(Number((durationSeconds / 2).toFixed(4)));
  } else {
    for (let i = 0; i < frameCount; i++) {
      const raw = start + (i * span) / (frameCount - 1);
      const rounded = Number(raw.toFixed(4));
      timestamps.push(rounded);
    }
  }

  return {
    durationSeconds,
    targetFps: cfg.targetFps,
    effectiveFps: frameCount / durationSeconds,
    frameCount,
    timestamps,
  };
}
