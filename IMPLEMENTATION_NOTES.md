# Implementation notes and QA

## Scope decisions

- Kept the original Dashboard, AI Analysis and Exercise Library screens unchanged in OpenPencil.
- Added 11 feature design pages (desktop content and mobile counterpart) plus an App Sitemap & Interaction Map page.
- Built each meaningful navigation option as its own React route. The upload, validation, progress and result steps remain states inside `/analysis` so the main navigation does not fragment the task.
- Dashboard KPI values are computed from local user history. There are no fake starter records or pre-filled scores.
- Only bodyweight squat is enabled. Other exercise cards link to explanatory detail pages but are not selectable for analysis.

## Verification performed

- Parsed all TypeScript/TSX source files with the TypeScript compiler parser: **0 syntax errors**.
- Attempted `npm install`; the environment could not resolve `registry.npmjs.org` (`EAI_AGAIN`). Consequently `node_modules` could not be installed and `npm run build` could not complete here. Run the install/build commands in an environment with npm registry access before deployment.
- OpenPencil source was checkpointed before expansion. Original pages retained their original page IDs and artboard IDs. Expanded screens were appended to new pages.

## Next engineering validation

1. Install dependencies and run `npm run typecheck` and `npm run build`.
2. Test camera on HTTPS/localhost in Chromium, Firefox and Safari; confirm MediaRecorder codecs.
3. Test MediaPipe GPU initialization and CPU fallback on low-end devices.
4. Calibrate rep-cycle thresholds against consented squat recordings and compare landmarks against a trusted reference before adding any quality score.
5. Add automated route/component tests and a browser E2E pass at 390 px, tablet width and 1440 px.
6. Display the SDK metrics telemetry disclosure before analysis; the video itself remains on-device.
