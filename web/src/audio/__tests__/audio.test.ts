import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BgmController } from '../bgm.js';
import { isSfxMuted, playUiSfx, setSfxMuted } from '../sfx.js';

function createMockAudioContext() {
  const gainParam = {
    value: 0.045,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn((v: number) => {
      gainParam.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      gainParam.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn(),
  };
  const gainNode = {
    gain: gainParam,
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const makeOsc = () => ({
    type: 'sine' as OscillatorType,
    frequency: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 1.0,
    destination: {},
    createGain: vi.fn(() => gainNode),
    createOscillator: vi.fn(() => makeOsc()),
  };
  return { ctx: ctx as unknown as AudioContext, gainNode, gainParam };
}

describe('Web Audio SFX & BgmController', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    setSfxMuted(false);
  });

  it('tracks independent SFX mute state and safely no-ops without browser window', () => {
    expect(isSfxMuted()).toBe(false);
    setSfxMuted(true);
    expect(isSfxMuted()).toBe(true);
    expect(() => playUiSfx('level_up')).not.toThrow();
    setSfxMuted(false);
    expect(() => playUiSfx('dice_roll')).not.toThrow();
  });

  it('manages track lifecycle, mute/unmute, TTS ducking, and clean disposal', () => {
    const mock = createMockAudioContext();
    const bgm = new BgmController(() => mock.ctx);

    bgm.setTrack('town');
    expect(bgm.isPlaying()).toBe(false); // Locked until audio unlocked

    bgm.setUnlocked(true);
    expect(bgm.isPlaying()).toBe(true);
    expect(bgm.getTrack()).toBe('town');

    // TTS ducking lowers gain smoothly and restores on un-duck
    bgm.setDucked(true);
    expect(bgm.isDucked()).toBe(true);
    expect(mock.gainParam.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
    );
    const duckedTarget = mock.gainParam.value;
    bgm.setDucked(false);
    expect(bgm.isDucked()).toBe(false);
    expect(mock.gainParam.value).toBeGreaterThan(duckedTarget);

    // Muting stops playback while preserving selected track
    bgm.setMuted(true);
    expect(bgm.isPlaying()).toBe(false);
    expect(bgm.getTrack()).toBe('town');

    // Unmuting resumes selected track
    bgm.setMuted(false);
    expect(bgm.isPlaying()).toBe(true);

    // Switching to boss updates track cleanly and dispose disconnects gain
    bgm.setTrack('boss');
    expect(bgm.getTrack()).toBe('boss');
    expect(bgm.isPlaying()).toBe(true);

    bgm.dispose();
    expect(bgm.isPlaying()).toBe(false);
    expect(mock.gainNode.disconnect).toHaveBeenCalledOnce();
  });
});
