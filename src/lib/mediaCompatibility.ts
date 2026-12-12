const PREFERRED_RECORDER_MIME_TYPES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1',
  'video/mp4',
] as const;

/**
 * Select the first supported MediaRecorder MIME type using `MediaRecorder.isTypeSupported`.
 * Returns `undefined` if `MediaRecorder` or `isTypeSupported` is unavailable or none match,
 * allowing the browser to fall back to its own default container/codec.
 */
export function selectSupportedRecorderMimeType(
  recorderCtor: { isTypeSupported?: (mimeType: string) => boolean } | undefined =
    typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined,
): string | undefined {
  if (!recorderCtor || typeof recorderCtor.isTypeSupported !== 'function') {
    return undefined;
  }

  for (const candidate of PREFERRED_RECORDER_MIME_TYPES) {
    try {
      if (recorderCtor.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore browser-specific errors from malformed codec queries.
    }
  }

  return undefined;
}

/**
 * Derive a matching file extension for a recorded video MIME type.
 */
export function extensionForVideoMimeType(mimeType: string | undefined): 'mp4' | 'webm' {
  if (mimeType && mimeType.toLowerCase().includes('mp4')) {
    return 'mp4';
  }
  return 'webm';
}

/**
 * Resolve finite video duration, working around Chromium MediaRecorder WebM blobs
 * that initially report `video.duration === Infinity` on `loadedmetadata`.
 */
export async function resolveFiniteDuration(
  video: HTMLVideoElement,
  signal?: AbortSignal,
  timeoutMs = 5000,
): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return video.duration;
  }

  if (video.duration !== Number.POSITIVE_INFINITY) {
    return 0;
  }

  return new Promise<number>((resolve, reject) => {
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    const finishWithDuration = () => {
      const resolved =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      cleanup();
      try {
        video.currentTime = 0;
      } catch {
        // Ignore reset errors on partially released elements.
      }
      resolve(resolved);
    };

    const onDurationChange = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finishWithDuration();
      }
    };

    const onSeeked = () => {
      finishWithDuration();
    };

    const onError = () => {
      cleanup();
      resolve(0);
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
      finishWithDuration();
    }, timeoutMs);

    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      video.currentTime = 1e101;
    } catch {
      finishWithDuration();
    }
  });
}
