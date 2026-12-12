---
name: computer-vision-validation
description: >-
  Use when writing tests, building synthetic landmark fixtures, evaluating
  angle/rep-counting accuracy, calibrating confidence thresholds, or validating
  pose-analysis changes against reference videos.
---

# Computer Vision Validation

Validate deterministic pose geometry, phase detection, and confidence gates rigorously before claiming accuracy improvements.

## 1. Mathematical & Geometry Unit Tests

- Extract pure functions (`angle`, torso inclination, side selection, rep-state machine, summary aggregation) so they can be unit-tested in Node without a browser or live MediaPipe WASM download.
- Test edge cases: `0°`, `90°`, `180°`, collinear points, zero-length vectors (coincident landmarks), non-square aspect ratios, and `NaN`/missing landmarks.

## 2. Synthetic Landmark Sequences

- Build deterministic synthetic landmark sequences (JSON fixtures) covering:
  - Clean 1-rep, 3-rep, and 5-rep side-view squats at varying depths (quarter, parallel, deep).
  - Partial/aborted reps (descend without returning to standing) — must not count as a completed rep.
  - Noisy jitter near phase thresholds — hysteresis must prevent double-counting.
  - Dropped/occluded frames (`visibility <= threshold` or `null` landmarks) — must degrade gracefully and lower `detectionRate`.
  - Non-squat standing/walking clips — must yield `0` reps (false-positive check).

## 3. Reference Video & Participant-Separated Evaluation

- Maintain a manifest of manually annotated reference videos (ground-truth rep counts, approximate phase timestamps, camera angle, lighting/framing conditions).
- **Participant-separated splits**: Never tune thresholds and report validation metrics on the same participant's videos. Keep calibration/tuning participants strictly separate from held-out validation participants.
- Track both **false positives** (phantom reps, false form warnings on good reps or low-confidence clips) and **false negatives** (missed reps, missed low-visibility warnings).

## 4. Temporal Consistency & Confidence Calibration

- Verify frame-to-frame angle continuity on steady clips (flagging sudden impossible angle jumps caused by left/right side-flipping or misdetections).
- Check that low-confidence / poorly framed clips trigger quality warnings instead of confident geometric claims.
- Run regression suites against all saved fixtures whenever `src/lib/pose.ts` or `src/lib/analysis.ts` changes.
