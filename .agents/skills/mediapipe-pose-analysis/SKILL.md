---
name: mediapipe-pose-analysis
description: >-
  Use when configuring, debugging, or improving MediaPipe Pose Landmarker
  initialization, WASM/model loading, GPU/CPU delegate fallback, landmark
  coordinates, visibility/presence confidence filtering, or temporal smoothing.
---

# MediaPipe Pose Analysis

Use `@mediapipe/tasks-vision` (`PoseLandmarker`) reliably in browser environments, grounded in official MediaPipe Pose Landmarker documentation.

## Initialization & Assets

- Keep `MEDIAPIPE_WASM_VERSION` in `src/lib/pose.ts` aligned with the installed `@mediapipe/tasks-vision` version in `package-lock.json`.
- Verify WASM/JS asset responses (`verifyWasmAsset`) so CDN HTML error pages fail fast with actionable diagnostics rather than opaque WASM compile errors.
- Cache the loader promise only on success; reset `loader = null` on failure so users can retry.
- Support `GPU` delegate with automatic fallback to `CPU` (`switchToCpuLandmarker`) both at initialization and on first-frame `detectForVideo` failure.

## Running Mode & Timestamps

- In `runningMode: 'VIDEO'`, `detectForVideo(image, timestampMs)` **requires strictly increasing integer/numeric timestamps** across the lifetime of a `PoseLandmarker` instance. Never pass `0` twice or reuse timestamps from a previous video on the same instance.
- Set `numPoses: 1` for single-person MVP analysis and enforce explicit confidence thresholds (`minPoseDetectionConfidence`, `minPosePresenceConfidence`, `minTrackingConfidence`).

## Landmarks, Coordinates & Confidence

- `result.landmarks[0]` returns 33 normalized image-space landmarks (`x`, `y` in `[0, 1]`, `z` relative depth, plus `visibility` and `presence`).
- Always scale `x * width` and `y * height` using the **same canvas/image aspect ratio** before computing 2D angles; computing angles directly on normalized `[0, 1]` coordinates distorts angles on non-square videos.
- Check `visibility` (and `presence` where applicable) on **every** landmark used in a joint calculation before computing angles. Treat low-confidence frames as `null` (missing) rather than interpolating blindly.
- Select the camera-facing side (`left` vs `right` hip/knee/ankle/shoulder) deterministically using landmark visibility/presence, and avoid silently switching sides mid-rep without flagging side-switch uncertainty.

## Temporal Smoothing & Quality Assessment

- Low-FPS sampling (`2 fps`) cannot support aggressive temporal smoothing without blunting peak knee flexion; if sample rate increases (e.g., `10–30 fps`), apply a phase-preserving filter (such as One-Euro filter) to landmark coordinates before angle calculation.
- Compute and surface pose quality metrics (e.g., `detectionRate = detectedFrames / framesChecked`, minimum landmark visibility, framing completeness) so downstream biomechanics rules suppress feedback when tracking is unreliable.
