import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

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

type DelegateMode = 'GPU' | 'CPU';

interface LandmarkerHandle {
  landmarker: PoseLandmarker;
  delegate: DelegateMode;
}

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// Must match the installed @mediapipe/tasks-vision version in package-lock.json.
const MEDIAPIPE_WASM_VERSION = '0.10.35';

const WASM_URLS = [
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`,
  `https://unpkg.com/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`,
];

const TARGET_FPS = 2;
const MAX_FRAMES = 60;
const MIN_FRAMES = 4;
const ANALYSIS_MAX_LONG_EDGE = 640;
const ANALYSIS_MAX_SHORT_EDGE = 360;

let loader: Promise<LandmarkerHandle> | null = null;
// MediaPipe VIDEO mode requires strictly increasing timestamps across the lifetime of a PoseLandmarker instance.
let lastVideoTimestampMs = 0;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Analysis cancelled', 'AbortError');
  }
}

async function verifyWasmAsset(url: string, kind: 'js' | 'wasm'): Promise<void> {
  const response = await fetch(url, { method: 'HEAD' });

  // Some proxies disallow HEAD; let the actual loader handle that case.
  if (response.status === 405) {
    return;
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while checking ${url}`);
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/plain') || contentType.includes('text/html')) {
    throw new Error(`Unexpected MIME type "${contentType}" for ${url}`);
  }

  if (
    kind === 'wasm' &&
    contentType &&
    !contentType.includes('application/wasm') &&
    !contentType.includes('application/octet-stream')
  ) {
    throw new Error(`Unexpected WASM MIME type "${contentType}" for ${url}`);
  }
}

async function createWithDelegate(
  fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  delegate: DelegateMode,
): Promise<LandmarkerHandle> {
  const landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  return { landmarker, delegate };
}

async function createLandmarker(preferredDelegate?: DelegateMode): Promise<LandmarkerHandle> {
  let lastError: unknown;

  for (const wasmUrl of WASM_URLS) {
    try {
      const fileset = await FilesetResolver.forVisionTasks(wasmUrl);

      if (fileset.wasmLoaderPath) {
        await verifyWasmAsset(fileset.wasmLoaderPath.toString(), 'js');
      }
      if (fileset.wasmBinaryPath) {
        await verifyWasmAsset(fileset.wasmBinaryPath.toString(), 'wasm');
      }

      if (preferredDelegate === 'CPU') {
        return await createWithDelegate(fileset, 'CPU');
      }

      try {
        return await createWithDelegate(fileset, 'GPU');
      } catch (gpuError) {
        console.warn('MediaPipe GPU initialization failed; retrying with CPU.', gpuError);
        return await createWithDelegate(fileset, 'CPU');
      }
    } catch (error) {
      lastError = error;
      console.warn(`MediaPipe initialization failed from ${wasmUrl}`, error);
    }
  }

  throw new Error(
    `MediaPipe could not initialize on GPU or CPU. ${
      lastError instanceof Error ? lastError.message : String(lastError ?? '')
    }`,
  );
}

async function getLandmarker(): Promise<LandmarkerHandle> {
  if (!loader) {
    loader = createLandmarker();
  }

  try {
    return await loader;
  } catch (error) {
    // Allow a later retry instead of permanently caching a rejected promise.
    loader = null;
    throw error;
  }
}

async function switchToCpuLandmarker(previous: LandmarkerHandle): Promise<LandmarkerHandle> {
  try {
    previous.landmarker.close();
  } catch {
    // Ignore cleanup errors from a failed GPU instance.
  }

  loader = createLandmarker('CPU');
  try {
    return await loader;
  } catch (error) {
    loader = null;
    throw error;
  }
}

function getAnalysisDimensions(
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

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

function angle(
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

function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  if (video.readyState >= 1) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', done);
      video.removeEventListener('error', fail);
      signal?.removeEventListener('abort', onAbort);
    };
    const done = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error('Browser could not read this video.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Analysis cancelled', 'AbortError'));
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }

    video.addEventListener('loadedmetadata', done, { once: true });
    video.addEventListener('error', fail, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function seek(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  if (Math.abs(video.currentTime - time) < 0.001 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', fail);
      signal?.removeEventListener('abort', onAbort);
    };
    const done = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error('Unable to seek this video.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Analysis cancelled', 'AbortError'));
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }

    video.addEventListener('seeked', done, { once: true });
    video.addEventListener('error', fail, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = time;
  });
}

export async function analyzeSquatVideo(
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<PoseReport> {
  throwIfAborted(signal);
  let handle = await getLandmarker();
  throwIfAborted(signal);

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    throw new Error('Could not create a 2D canvas context for frame sampling.');
  }

  try {
    await waitForMetadata(video, signal);

    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('The selected video has no valid duration.');
    }

    const { width, height } = getAnalysisDimensions(video.videoWidth, video.videoHeight);
    canvas.width = width;
    canvas.height = height;

    const frames = Math.max(MIN_FRAMES, Math.min(MAX_FRAMES, Math.ceil(duration * TARGET_FPS)));
    const values: {
      time: number;
      knee: number | null;
      torso: number | null;
    }[] = [];
    const runOffsetMs = lastVideoTimestampMs + 100;

    for (let i = 0; i < frames; i++) {
      throwIfAborted(signal);

      const time = Math.min(
        Math.max(0.05, duration - 0.05),
        Math.max(0.05, i * (duration / frames)),
      );
      await seek(video, time, signal);
      throwIfAborted(signal);

      ctx.drawImage(video, 0, 0, width, height);

      const timestamp = Math.max(
        runOffsetMs + Math.round(time * 1000),
        lastVideoTimestampMs + 1,
      );
      lastVideoTimestampMs = timestamp;

      let result;
      try {
        result = handle.landmarker.detectForVideo(canvas, timestamp);
      } catch (inferenceError) {
        if (handle.delegate === 'GPU') {
          console.warn(
            'MediaPipe GPU inference failed; falling back to CPU.',
            inferenceError,
          );
          handle = await switchToCpuLandmarker(handle);
          result = handle.landmarker.detectForVideo(canvas, timestamp);
        } else {
          throw inferenceError;
        }
      }

      const landmarks = result.landmarks[0];
      let knee: number | null = null;
      let torso: number | null = null;

      if (landmarks) {
        const sides = [
          { shoulder: 11, hip: 23, knee: 25, ankle: 27 },
          { shoulder: 12, hip: 24, knee: 26, ankle: 28 },
        ].sort(
          (a, b) =>
            (landmarks[b.hip]?.visibility ?? 0) -
            (landmarks[a.hip]?.visibility ?? 0),
        );

        const side = sides[0];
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

        if (points.every((point) => point.visibility > 0.35)) {
          knee = angle(points[1], points[2], points[3]);
          torso =
            (Math.atan2(
              Math.abs(points[0].x - points[1].x),
              Math.abs(points[0].y - points[1].y),
            ) *
              180) /
            Math.PI;
        }
      }

      values.push({ time, knee, torso });
      onProgress(Math.round(((i + 1) / frames) * 100));
      await yieldToMain();
    }

    const valid = values.filter((value) => value.knee !== null);
    const knees = valid.map((value) => value.knee as number);
    const torsos = values
      .map((value) => value.torso)
      .filter((value): value is number => value !== null);

    let repCount = 0;
    let phase: 'standing' | 'descending' | 'bottom' = 'standing';

    for (const value of values) {
      if (value.knee === null) continue;

      if (phase === 'standing' && value.knee < 135) {
        phase = 'descending';
      } else if (phase === 'descending' && value.knee < 110) {
        phase = 'bottom';
      } else if (phase === 'bottom' && value.knee > 155) {
        repCount++;
        phase = 'standing';
      }
    }

    const rate = valid.length / frames;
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
      framesChecked: frames,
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
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
