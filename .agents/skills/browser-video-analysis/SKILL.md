---
name: browser-video-analysis
description: >-
  Use when working on browser-based video decoding, HTMLVideoElement metadata
  or seeking, canvas frame extraction, sampling rates, playback-analysis
  synchronization, AbortSignal cancellation, or camera recording in this project.
---

# Browser Video Analysis

Ensure deterministic, leak-free, cross-browser video processing in the browser.

## Video Validation & Metadata

- Validate MIME type/extension, file size, finite duration, and minimum pixel dimensions before analysis (`src/lib/analysis.ts`).
- Always wait for `loadedmetadata` (or `readyState >= 1`) before reading `video.duration`, `videoWidth`, or `videoHeight`.
- Guard against non-finite or zero durations (common in unfinalized `MediaRecorder` WebM streams).

## Frame Extraction & Timestamp Accuracy

- Seek with a `seeked` listener and `AbortSignal` support (`seek()` in `src/lib/pose.ts`), avoiding `0` or exact `duration` edge frames (clamp within `[0.05, duration - 0.05]`).
- Draw frames to an offscreen `<canvas>` scaled to bounded analysis dimensions (`getAnalysisDimensions`) to cap memory and inference cost while preserving aspect ratio.
- Record the actual sampled media timestamp (`time` in seconds) alongside each measurement; keep MediaPipe `VIDEO` mode timestamps strictly monotonically increasing across runs (`lastVideoTimestampMs`).
- When moving beyond fixed low-FPS sampling (`TARGET_FPS = 2`, `MAX_FRAMES = 60`), evaluate `requestVideoFrameCallback` (with `seek` fallback for unsupported browsers) or WebCodecs/Worker pipelines without breaking Safari/Firefox compatibility.

## Cancellation, Memory & Yielding

- Wire every long-running analysis loop to an `AbortController` / `AbortSignal` and check `signal?.aborted` before and after every async `seek` and inference step.
- Yield to the main thread (`yieldToMain`) between frames so progress UI and the Cancel button remain responsive.
- Always clean up in `finally` blocks:
  - Revoke every `URL.createObjectURL(...)` with `URL.revokeObjectURL(...)`.
  - Clear `video.src` / `video.removeAttribute('src')` and call `video.load()`.
  - Zero `canvas.width = 0; canvas.height = 0;` to release backing buffers.
  - Stop all `MediaStreamTrack`s on camera close, unmount, or recording completion.

## Browser Compatibility

- Camera capture (`getUserMedia`) requires HTTPS or `localhost`.
- Check `window.MediaRecorder` availability and negotiate supported MIME types rather than assuming `video/webm` on all Safari/iOS versions.
