import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { resolveFiniteDuration } from './mediaCompatibility';
import {
  buildPoseReport,
  computeAnalysisDimensions,
  extractFrameMetrics,
  type FrameMetric,
  type PoseReport,
} from './squatAnalysis';
import { buildSamplingPlan } from './videoSampling';

export type { PoseReport };

type DelegateMode = 'GPU' | 'CPU';

interface LandmarkerHandle {
  landmarker: PoseLandmarker;
  delegate: DelegateMode;
}

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// Must match the pinned @mediapipe/tasks-vision version in package.json and package-lock.json.
export const MEDIAPIPE_WASM_VERSION = '0.10.35';

export const WASM_URLS = [
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`,
  `https://unpkg.com/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`,
];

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

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

const MEDIA_STEP_TIMEOUT_MS = 15000;

function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  if (video.readyState >= 1) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (timerId !== undefined) clearTimeout(timerId);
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

    timerId = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out while reading video metadata.'));
    }, MEDIA_STEP_TIMEOUT_MS);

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
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (timerId !== undefined) clearTimeout(timerId);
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

    timerId = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out while seeking video frame.'));
    }, MEDIA_STEP_TIMEOUT_MS);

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

    const duration = await resolveFiniteDuration(video, signal);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('The selected video has no valid duration.');
    }

    const { width, height } = computeAnalysisDimensions(video.videoWidth, video.videoHeight);
    canvas.width = width;
    canvas.height = height;

    const plan = buildSamplingPlan(duration);
    const values: FrameMetric[] = [];
    const runOffsetMs = lastVideoTimestampMs + 100;

    for (let i = 0; i < plan.frameCount; i++) {
      throwIfAborted(signal);

      const time = plan.timestamps[i];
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

      const { knee, torso } = extractFrameMetrics(result.landmarks[0], width, height);

      values.push({ time, knee, torso });
      onProgress(Math.round(((i + 1) / plan.frameCount) * 100));
      await yieldToMain();
    }

    return buildPoseReport(values, plan.frameCount);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
