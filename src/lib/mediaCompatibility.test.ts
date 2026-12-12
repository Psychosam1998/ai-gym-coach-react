import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  extensionForVideoMimeType,
  resolveFiniteDuration,
  selectSupportedRecorderMimeType,
} from './mediaCompatibility';
import { validateVideo } from './analysis';

function createMockVideoElement(initialDuration: number) {
  const listeners = new Map<string, Set<EventListener>>();
  const video = {
    duration: initialDuration,
    currentTime: 0,
    videoWidth: 1280,
    videoHeight: 720,
    preload: '',
    src: '',
    onloadedmetadata: null as (() => void) | null,
    onerror: null as (() => void) | null,
    addEventListener(type: string, fn: EventListener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string) {
      for (const fn of [...(listeners.get(type) ?? [])]) {
        fn(new Event(type));
      }
    },
    removeAttribute: vi.fn((attr: string) => {
      if (attr === 'src') video.src = '';
    }),
    load: vi.fn(),
  };
  return video;
}

describe('MediaRecorder MIME negotiation & extension mapping', () => {
  it('selects the first supported MIME type in preference order', () => {
    const mockRecorder = {
      isTypeSupported: (mime: string) =>
        mime === 'video/webm;codecs=vp8' || mime === 'video/webm',
    };
    expect(selectSupportedRecorderMimeType(mockRecorder)).toBe('video/webm;codecs=vp8');
  });

  it('selects MP4 fallback for Safari-like environments', () => {
    const mockRecorder = {
      isTypeSupported: (mime: string) => mime === 'video/mp4',
    };
    expect(selectSupportedRecorderMimeType(mockRecorder)).toBe('video/mp4');
  });

  it('returns undefined when MediaRecorder or isTypeSupported is unavailable or throws', () => {
    expect(selectSupportedRecorderMimeType(undefined)).toBeUndefined();
    expect(selectSupportedRecorderMimeType({})).toBeUndefined();
    expect(
      selectSupportedRecorderMimeType({
        isTypeSupported: () => {
          throw new Error('unsupported');
        },
      }),
    ).toBeUndefined();
  });

  it('maps MIME types to matching file extensions', () => {
    expect(extensionForVideoMimeType('video/mp4;codecs=avc1')).toBe('mp4');
    expect(extensionForVideoMimeType('video/webm;codecs=vp9')).toBe('webm');
    expect(extensionForVideoMimeType(undefined)).toBe('webm');
  });
});

describe('WebM Infinity duration resolution & cancellation', () => {
  it('returns finite positive duration immediately', async () => {
    const mockVideo = createMockVideoElement(8.5);
    await expect(
      resolveFiniteDuration(mockVideo as unknown as HTMLVideoElement),
    ).resolves.toBe(8.5);
  });

  it('resolves Chromium MediaRecorder Infinity duration via seeked/durationchange and resets currentTime', async () => {
    const mockVideo = createMockVideoElement(Number.POSITIVE_INFINITY);
    const promise = resolveFiniteDuration(mockVideo as unknown as HTMLVideoElement);

    expect(mockVideo.currentTime).toBe(1e101);
    mockVideo.duration = 4.25;
    mockVideo.dispatch('durationchange');

    await expect(promise).resolves.toBe(4.25);
    expect(mockVideo.currentTime).toBe(0);
  });

  it('rejects with AbortError when cancelled while resolving Infinity duration', async () => {
    const mockVideo = createMockVideoElement(Number.POSITIVE_INFINITY);
    const controller = new AbortController();
    const promise = resolveFiniteDuration(
      mockVideo as unknown as HTMLVideoElement,
      controller.signal,
    );

    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('validateVideo format & resource cleanup', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects unsupported file formats without calling URL.createObjectURL', async () => {
    const createObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const result = await validateVideo(file);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('MP4, MOV, or WebM');
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('revokes object URL and cleans up video element on decode error', async () => {
    const mockVideo = createMockVideoElement(0);
    const createObjectURL = vi.fn(() => 'blob:mock-video-1');
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', {
      createElement: vi.fn(() => mockVideo),
    });

    const file = new File(['bad'], 'corrupt.mp4', { type: 'video/mp4' });
    const pending = validateVideo(file);
    mockVideo.onerror?.();

    const result = await pending;
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('could not be decoded');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-video-1');
    expect(mockVideo.removeAttribute).toHaveBeenCalledWith('src');
    expect(mockVideo.load).toHaveBeenCalled();
  });

  it('accepts valid portrait video and cleans up object URL', async () => {
    const mockVideo = createMockVideoElement(6.2);
    mockVideo.videoWidth = 720;
    mockVideo.videoHeight = 1280;
    const createObjectURL = vi.fn(() => 'blob:mock-video-2');
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', {
      createElement: vi.fn(() => mockVideo),
    });

    const file = new File(['ok'], 'portrait.mov', { type: 'video/quicktime' });
    const pending = validateVideo(file);
    mockVideo.onloadedmetadata?.();

    const result = await pending;
    expect(result).toEqual({
      valid: true,
      duration: 6.2,
      width: 720,
      height: 1280,
    });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-video-2');
    expect(mockVideo.removeAttribute).toHaveBeenCalledWith('src');
  });
});
