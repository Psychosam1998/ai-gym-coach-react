export interface PoseReport {
  framesChecked: number;
  detectedFrames: number;
  detectionRate: number;
  repCount: number;
  meanKneeAngle: number | null;
  minKneeAngle: number | null;
  meanTorsoAngle: number | null;
  notes: string[];
  timestamps: { time: number; knee: number | null }[];
}

export interface PoseLandmarkPoint {
  x: number;
  y: number;
  visibility?: number;
}

export interface FrameMetric {
  time: number;
  knee: number | null;
  torso: number | null;
}

export interface SideLandmarks {
  shoulder: number;
  hip: number;
  knee: number;
  ankle: number;
}

export const ANALYSIS_MAX_LONG_EDGE = 640;
export const ANALYSIS_MAX_SHORT_EDGE = 360;

const SIDE_LANDMARK_PAIRS: readonly SideLandmarks[] = [
  { shoulder: 11, hip: 23, knee: 25, ankle: 27 },
  { shoulder: 12, hip: 24, knee: 26, ankle: 28 },
];

/**
 * Compute bounded canvas dimensions preserving video aspect ratio.
 */
export function computeAnalysisDimensions(
  videoWidth: number,
  videoHeight: number,
): { width: number; height: number } {
  const isLandscape = videoWidth >= videoHeight;
  const maxWidth = isLandscape ? ANALYSIS_MAX_LONG_EDGE : ANALYSIS_MAX_SHORT_EDGE;
  const maxHeight = isLandscape ? ANALYSIS_MAX_SHORT_EDGE : ANALYSIS_MAX_LONG_EDGE;
  const scale = Math.min(1, maxWidth / videoWidth, maxHeight / videoHeight);

  return {
    width: Math.max(2, Math.round(videoWidth * scale)),
    height: Math.max(2, Math.round(videoHeight * scale)),
  };
}

/**
 * Compute the 2D interior angle (in degrees) at vertex `b` formed by `a-b-c`.
 * Returns `null` if either segment has zero length.
 */
export function calculateJointAngle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): number | null {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const denom = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);

  if (!denom) return null;

  return (
    (Math.acos(Math.max(-1, Math.min(1, dot / denom))) * 180) /
    Math.PI
  );
}

/**
 * Select the camera-facing side (left or right) with higher hip landmark visibility.
 */
export function selectVisibleSide(
  landmarks: readonly PoseLandmarkPoint[],
): SideLandmarks {
  const sides = [...SIDE_LANDMARK_PAIRS].sort(
    (a, b) =>
      (landmarks[b.hip]?.visibility ?? 0) -
      (landmarks[a.hip]?.visibility ?? 0),
  );
  return sides[0];
}

/**
 * Extract 2D knee and torso inclination angles from normalized pose landmarks
 * scaled to the analysis canvas dimensions.
 */
export function extractFrameMetrics(
  landmarks: readonly PoseLandmarkPoint[] | undefined,
  width: number,
  height: number,
): { knee: number | null; torso: number | null } {
  if (!landmarks) {
    return { knee: null, torso: null };
  }

  const side = selectVisibleSide(landmarks);
  const rawPoints = [
    landmarks[side.shoulder],
    landmarks[side.hip],
    landmarks[side.knee],
    landmarks[side.ankle],
  ];

  const points = rawPoints.map((point) => ({
    x: point.x * width,
    y: point.y * height,
    visibility: point.visibility ?? 0,
  }));

  if (!points.every((point) => point.visibility > 0.35)) {
    return { knee: null, torso: null };
  }

  const knee = calculateJointAngle(points[1], points[2], points[3]);
  const torso =
    (Math.atan2(
      Math.abs(points[0].x - points[1].x),
      Math.abs(points[0].y - points[1].y),
    ) *
      180) /
    Math.PI;

  return { knee, torso };
}

export type SquatPhase = 'standing' | 'descending' | 'bottom' | 'ascending';

/**
 * Configurable knee-angle state machine parameters.
 *
 * Note: Default angle values (135/110/155 deg) preserve the baseline prototype
 * landmarks and are NOT claimed as universal biomechanical standards across all
 * body proportions or camera angles. Hysteresis bands, minimum excursion, and
 * missing-frame limits reduce false positives from landmark jitter and gaps.
 */
export interface SquatRepConfig {
  descentEnterDeg: number;
  standingReturnDeg: number;
  bottomEnterDeg: number;
  bottomExitDeg: number;
  standingCompleteDeg: number;
  minExcursionDeg: number;
  minBottomFrames: number;
  maxConsecutiveMissingFrames: number;
}

export const DEFAULT_SQUAT_REP_CONFIG: SquatRepConfig = {
  descentEnterDeg: 135,
  standingReturnDeg: 150,
  bottomEnterDeg: 110,
  bottomExitDeg: 122,
  standingCompleteDeg: 155,
  minExcursionDeg: 40,
  minBottomFrames: 1,
  maxConsecutiveMissingFrames: 2,
};

/**
 * Count approximate squat cycles from sampled knee angles using a four-phase
 * hysteresis state machine (`standing` -> `descending` -> `bottom` -> `ascending` -> `standing`).
 */
export function countSquatReps(
  values: readonly FrameMetric[],
  config: Partial<SquatRepConfig> = {},
): number {
  const cfg: SquatRepConfig = { ...DEFAULT_SQUAT_REP_CONFIG, ...config };

  let repCount = 0;
  let phase: SquatPhase = 'standing';
  let peakStandingKnee: number | null = null;
  let minBottomKnee: number | null = null;
  let bottomFrames = 0;
  let consecutiveMissing = 0;

  const resetToStanding = (standingKnee: number | null) => {
    phase = 'standing';
    peakStandingKnee = standingKnee;
    minBottomKnee = null;
    bottomFrames = 0;
  };

  const hasSufficientEvidence = () =>
    bottomFrames >= cfg.minBottomFrames &&
    peakStandingKnee !== null &&
    minBottomKnee !== null &&
    peakStandingKnee - minBottomKnee >= cfg.minExcursionDeg;

  for (const value of values) {
    if (value.knee === null) {
      consecutiveMissing++;
      if (consecutiveMissing > cfg.maxConsecutiveMissingFrames) {
        resetToStanding(null);
      }
      continue;
    }

    const knee = value.knee;
    consecutiveMissing = 0;

    if (phase === 'standing') {
      peakStandingKnee =
        peakStandingKnee === null ? knee : Math.max(peakStandingKnee, knee);
      if (knee < cfg.descentEnterDeg) {
        phase = 'descending';
        minBottomKnee = null;
        bottomFrames = 0;
      }
    } else if (phase === 'descending') {
      if (knee < cfg.bottomEnterDeg) {
        phase = 'bottom';
        minBottomKnee = knee;
        bottomFrames = 1;
      } else if (knee >= cfg.standingReturnDeg) {
        resetToStanding(knee);
      }
    } else if (phase === 'bottom') {
      minBottomKnee =
        minBottomKnee === null ? knee : Math.min(minBottomKnee, knee);

      if (knee < cfg.bottomExitDeg) {
        bottomFrames++;
      } else if (knee >= cfg.standingCompleteDeg) {
        if (hasSufficientEvidence()) {
          repCount++;
        }
        resetToStanding(knee);
      } else {
        phase = 'ascending';
      }
    } else if (phase === 'ascending') {
      if (knee < cfg.bottomEnterDeg) {
        phase = 'bottom';
        minBottomKnee =
          minBottomKnee === null ? knee : Math.min(minBottomKnee, knee);
        bottomFrames++;
      } else if (knee >= cfg.standingCompleteDeg) {
        if (hasSufficientEvidence()) {
          repCount++;
        }
        resetToStanding(knee);
      }
    }
  }

  return repCount;
}

/**
 * Aggregate per-frame measurements into a summary `PoseReport`.
 */
export function buildPoseReport(
  values: readonly FrameMetric[],
  framesChecked: number,
): PoseReport {
  const valid = values.filter((value) => value.knee !== null);
  const knees = valid.map((value) => value.knee as number);
  const torsos = values
    .map((value) => value.torso)
    .filter((value): value is number => value !== null);

  const repCount = countSquatReps(values);
  const rate = valid.length / framesChecked;
  const notes: string[] = [];

  if (rate < 0.55) {
    notes.push(
      'Pose landmarks were visible in fewer than 55% of sampled frames. Improve lighting and keep your full body in view.',
    );
  }

  if (repCount === 0) {
    notes.push(
      'No complete squat cycle was confidently detected in the sampled frames. Try a longer clip with a clear standing start and finish.',
    );
  } else {
    notes.push(
      `Detected approximately ${repCount} squat cycle${repCount === 1 ? '' : 's'} from the sampled knee-angle pattern.`,
    );
  }

  if (knees.length) {
    notes.push(
      `Observed knee angle range: ${Math.round(Math.min(...knees))}° to ${Math.round(Math.max(...knees))}°. This is a geometric observation, not a form score.`,
    );
  }

  if (rate >= 0.75) {
    notes.push('A pose was detected consistently in most sampled frames.');
  }

  return {
    framesChecked,
    detectedFrames: valid.length,
    detectionRate: rate,
    repCount,
    meanKneeAngle: knees.length
      ? knees.reduce((sum, value) => sum + value, 0) / knees.length
      : null,
    minKneeAngle: knees.length ? Math.min(...knees) : null,
    meanTorsoAngle: torsos.length
      ? torsos.reduce((sum, value) => sum + value, 0) / torsos.length
      : null,
    notes,
    timestamps: values.map((value) => ({
      time: value.time,
      knee: value.knee,
    })),
  };
}
