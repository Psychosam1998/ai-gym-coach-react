---
name: gym-app-architecture
description: >-
  Use when designing, refactoring, or reviewing React and TypeScript modules in
  the AI Gym Coach application. Enforces clean separation between UI components
  and deterministic computer-vision/biomechanics logic, typed data contracts,
  reusable hooks, and minimal dependencies.
---

# Gym App Architecture

Maintain clean architectural boundaries in the AI Gym Coach React + TypeScript + Vite application (`src/`).

## Module Boundaries

- **Pure domain & CV math (`src/lib/`)**: Keep geometry, landmark normalization, phase detection, rep counting, and report generation in pure TypeScript modules with zero React/DOM component coupling.
- **Browser media & IO (`src/lib/`)**: Isolate `HTMLVideoElement`, `CanvasRenderingContext2D`, `MediaRecorder`, `localStorage`, and MediaPipe `PoseLandmarker` lifecycle behind typed async functions.
- **UI & routing (`src/pages/`, `src/components/`)**: Pages and components consume typed contracts (`PoseReport`, `VideoValidation`, `SessionRecord`, `AppData`) and callbacks; never embed angle math or MediaPipe SDK calls directly inside JSX components.
- **Reusable hooks**: Extract stateful browser workflows (camera stream lifecycle, video validation, abortable analysis runs) into focused custom hooks when a page component grows beyond presentation and wiring.

## Data Contracts & Privacy Boundaries

- Keep `src/lib/types.ts` as the single source of truth for persisted session schemas (`SessionRecord`, `AppData`, `STORE_KEY`).
- Never store raw `File`, `Blob`, or object URLs in `localStorage` or `SessionRecord`.
- Keep the current MVP strictly local-only: no backend, database, authentication, or paid infrastructure.
- **Future Gemini boundary**: When an explanation layer is added later, pass only measured summary JSON (`PoseReport`-derived metrics and confidence flags) across a dedicated server-side API boundary—never raw user videos or client-side API keys (`VITE_*`).

## Dependency & Code Discipline

- Do not add npm dependencies for problems solvable with standard browser APIs or small, well-tested local utilities.
- Preserve existing working routes, CSS tokens (`src/styles/tokens.css`), and local-first privacy guarantees.
- Use `npm.cmd run typecheck` (`tsc -b`) and `npm.cmd run build` to verify type safety after changes.
