import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import lock from '../../package-lock.json';
import installedPkg from '../../node_modules/@mediapipe/tasks-vision/package.json';
import { MEDIAPIPE_WASM_VERSION, WASM_URLS } from './pose';

describe('MediaPipe WASM and package version alignment', () => {
  it('pins @mediapipe/tasks-vision to an exact version matching MEDIAPIPE_WASM_VERSION in package.json', () => {
    const declared = pkg.dependencies['@mediapipe/tasks-vision'];
    expect(declared).toMatch(/^\d+\.\d+\.\d+$/);
    expect(declared).toBe(MEDIAPIPE_WASM_VERSION);
  });

  it('aligns package-lock.json and installed @mediapipe/tasks-vision with MEDIAPIPE_WASM_VERSION', () => {
    const rootDeps = lock.packages['']?.dependencies as Record<string, string> | undefined;
    const lockInstalled = lock.packages['node_modules/@mediapipe/tasks-vision'] as
      | { version?: string }
      | undefined;

    expect(rootDeps?.['@mediapipe/tasks-vision']).toBe(MEDIAPIPE_WASM_VERSION);
    expect(lockInstalled?.version).toBe(MEDIAPIPE_WASM_VERSION);
    expect(installedPkg.version).toBe(MEDIAPIPE_WASM_VERSION);
  });

  it('constructs WASM_URLS using the exact MEDIAPIPE_WASM_VERSION', () => {
    expect(WASM_URLS.length).toBeGreaterThan(0);
    for (const url of WASM_URLS) {
      expect(url).toContain(`@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`);
    }
  });

  it('exposes the expected WASM runtime assets in @mediapipe/tasks-vision exports', () => {
    expect(installedPkg.exports['./vision_wasm_internal.js']).toBe('./wasm/vision_wasm_internal.js');
    expect(installedPkg.exports['./vision_wasm_internal.wasm']).toBe('./wasm/vision_wasm_internal.wasm');
    expect(installedPkg.exports['./vision_wasm_nosimd_internal.js']).toBe('./wasm/vision_wasm_nosimd_internal.js');
    expect(installedPkg.exports['./vision_wasm_nosimd_internal.wasm']).toBe('./wasm/vision_wasm_nosimd_internal.wasm');
  });
});
