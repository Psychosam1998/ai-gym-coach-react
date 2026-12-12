# AI Gym Coach — React MVP

A responsive React + TypeScript + Vite web app based on the approved AI Gym Coach visual direction. The original three OpenPencil artboards were preserved. Expanded feature screens and a route map were added to the OpenPencil source document.

## Start locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. For production:

```bash
npm run build
npm run preview
```

## What works

- Responsive dashboard, desktop sidebar, mobile drawer and floating bottom navigation.
- Dedicated routes for dashboard, analysis, exercise library, sessions, session detail, progress, movement insights, coaching tips, notifications, profile, settings, help and exercise detail.
- Search/filter the exercise catalogue. Bodyweight squat is enabled; the rest are explicitly marked coming soon.
- Video upload, drag/drop, browser video metadata checks, local preview and camera recording (HTTPS or localhost required for camera access).
- Browser-side MediaPipe Pose Landmarker sampling. The first analysis downloads the MediaPipe WASM runtime and model; subsequent use may benefit from browser caching.
- Measured geometric observations: sampled landmark coverage, approximate knee angle range, and approximate squat cycle count.
- Local session metadata/history, profile preferences, export to JSON, and clear-local-data control.

## Analysis limitations

This MVP does **not** produce a validated form score, medical assessment, or injury diagnosis. It does not infer a reliable coaching grade from a handful of 2D landmarks. Rep counts and angles are approximate image-space observations and depend on view angle, body visibility, lighting, tracking quality and sample rate. A side-on view is recommended. No backend, authentication, cloud sync, or Gemini explanation layer is configured.

The source video is not uploaded to an app server or saved in local storage. It is sampled in the browser and released when the analysis page is closed. When session history is enabled, only the session metadata and sampled observations are saved in local storage. The public MediaPipe runtime/model is fetched from its hosting origin on first use, so first-run model loading requires a network connection. API reference: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?hl=en. MediaPipe documents that input video is processed on-device and not sent to Google, while the SDK may send limited usage/performance metrics.

## Main routes

| Route | Purpose |
|---|---|
| `/` | Dashboard / overview |
| `/analysis` | Upload or record, validate, process and view movement observations |
| `/library` | Exercise search and filters |
| `/library/:id` | Exercise detail / availability |
| `/sessions` | Local analysis history |
| `/sessions/:id` | Saved session detail |
| `/progress` | Session-consistency overview |
| `/insights` | Movement measurement explanations |
| `/tips` | Coaching education |
| `/notifications` | Session activity updates |
| `/profile` | Profile preferences |
| `/settings` | Session-history, data export and local reset |
| `/help` | Camera/video guidance and FAQ |

## Design source

OpenPencil document: https://cloud.openpencil.dev/documents/d71d41ef-38b1-45c9-8202-63a241c19de8

Original approved artboards remain on pages 1–3. New feature destination pages and the app sitemap were added after them. This project uses the previous developer handoff's exported SVG assets and normalized CSS aliases.
