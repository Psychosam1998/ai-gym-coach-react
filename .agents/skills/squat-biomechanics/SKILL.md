---
name: squat-biomechanics
description: >-
  Use when implementing, calibrating, or reviewing side-view bodyweight squat
  biomechanics: joint-angle calculations, trunk inclination, squat depth, phase
  transitions, rep counting, and confidence-aware coaching feedback.
---

# Squat Biomechanics (Side-View 2D)

Derive deterministic, evidence-backed squat observations from side-view 2D pose landmarks without overclaiming what a single camera angle can measure.

## Strict Biomechanical Scope & Restrictions

- **Side-view 2D only**: Do **not** claim reliable frontal-plane knee valgus/varus, bilateral left-vs-right symmetry, foot-flare angle, or 3D spinal flexion/torsion from a single side-view video.
- **No unvalidated universal thresholds**: Do **not** hardcode universal "pass/fail" biomechanics thresholds (e.g., arbitrary torso-angle cutoffs across all anthropometries) without documented justification and validation on annotated data. Report measured geometry and confidence-bounded observations clearly.
- **Evidence-backed feedback**: Every form observation or coaching note must cite the measured metric(s) (e.g., minimum knee angle, mean/peak torso inclination, detection coverage) and respect confidence gates.

## Joint Angles & Trunk Inclination

- Compute 2D joint angles in pixel-scaled coordinates (`x * width`, `y * height`):
  - **Knee angle** (hip -> knee -> ankle, landmarks `23/25/27` or `24/26/28`): ~170–180° standing, decreasing as the knee flexes.
  - **Hip angle** (shoulder -> hip -> knee, landmarks `11/23/25` or `12/24/26`): tracks hip flexion relative to thigh.
  - **Ankle dorsiflexion proxy** (knee -> ankle -> foot index/heel, landmarks `25/27/31` or `26/28/32`): only when foot landmarks pass visibility checks.
  - **Trunk inclination**: angle of shoulder–hip segment relative to vertical (`atan2(|dx|, |dy|)`), noting that camera tilt affects absolute vertical reference.
- Clamp dot-product cosine to `[-1, 1]` before `Math.acos` and guard against zero-length vectors.

## Phases & Rep-State Transitions

- Model squat cycles as an explicit state machine (`standing` -> `descending` -> `bottom` -> `ascending` -> `standing`) with hysteresis thresholds so landmark jitter does not double-count reps.
- Account for missing (`null`) frames: do not advance or reset rep state on a single dropped frame; handle incomplete reps (e.g., video ends at bottom) without crashing or fabricating a completed rep.
- Note that low sample rates (e.g., `2 fps`) can miss the true bottom frame and underestimate peak depth; factor sample rate into depth confidence.

## Confidence-Aware Feedback

- Gate rep counts and angle summaries on minimum `detectionRate` and per-frame landmark visibility.
- When `detectionRate` is low (e.g., `< 0.55` in `src/lib/pose.ts`), warn about framing/lighting/visibility rather than issuing form critiques.
