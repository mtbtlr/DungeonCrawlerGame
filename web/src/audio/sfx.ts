import type { CombatActionEvent } from '@dungeon/shared';

let sharedCtx: AudioContext | null = null;
let sfxMutedState = false;

export type UiSfxKind =
  | 'level_up'
  | 'dice_roll'
  | 'coin'
  | 'chest'
  | 'door'
  | 'boss_intro'
  | 'reaction';

export function setSfxMuted(muted: boolean): void {
  sfxMutedState = muted;
}

export function isSfxMuted(): boolean {
  return sfxMutedState;
}

export function getSharedAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx) return sharedCtx;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockSfxContext(): void {
  const ctx = getSharedAudioCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

function playTone(
  ctx: AudioContext,
  params: {
    type: OscillatorType;
    startFreq: number;
    endFreq: number;
    duration: number;
    gain: number;
    delay?: number;
  },
): void {
  const now = ctx.currentTime + (params.delay ?? 0);
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = params.type;
  osc.frequency.setValueAtTime(params.startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, params.endFreq), now + params.duration);
  vol.gain.setValueAtTime(0.0001, now);
  vol.gain.linearRampToValueAtTime(params.gain, now + 0.015);
  vol.gain.exponentialRampToValueAtTime(0.0001, now + params.duration);
  osc.connect(vol);
  vol.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + params.duration + 0.02);
}

function playNoiseBurst(ctx: AudioContext, duration: number, gain: number): void {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1400, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + duration);
  const vol = ctx.createGain();
  vol.gain.setValueAtTime(gain, ctx.currentTime);
  vol.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  src.connect(filter);
  filter.connect(vol);
  vol.connect(ctx.destination);
  src.start();
}

/** Plays retro Web Audio SFX matching a combat action event (attacks, defends, heals, crits, misses). */
export function playCombatSfx(event: CombatActionEvent): void {
  if (sfxMutedState) return;
  const ctx = getSharedAudioCtx();
  if (!ctx || ctx.state !== 'running') return;

  if (event.kind === 'move') {
    playTone(ctx, { type: 'sine', startFreq: 130, endFreq: 75, duration: 0.09, gain: 0.1 });
    return;
  }

  if (event.kind === 'defend') {
    // Crisp metallic shield clang harmonic fifth
    playTone(ctx, { type: 'triangle', startFreq: 392, endFreq: 340, duration: 0.24, gain: 0.18 });
    playTone(ctx, { type: 'sine', startFreq: 587, endFreq: 523, duration: 0.28, gain: 0.12, delay: 0.03 });
    return;
  }

  if (event.kind === 'heal') {
    // Warm ascending chime triad
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      playTone(ctx, {
        type: 'sine',
        startFreq: freq,
        endFreq: freq,
        duration: 0.22,
        gain: 0.11,
        delay: i * 0.06,
      });
    });
    return;
  }

  if (event.kind === 'buff') {
    playTone(ctx, { type: 'triangle', startFreq: 330, endFreq: 660, duration: 0.26, gain: 0.14 });
    playTone(ctx, { type: 'sine', startFreq: 495, endFreq: 990, duration: 0.26, gain: 0.09, delay: 0.05 });
    return;
  }

  // Attack / Enemy Attack / Offensive Rune
  if (event.hit === false) {
    // Soft descending whoosh for miss
    playTone(ctx, { type: 'sine', startFreq: 360, endFreq: 140, duration: 0.16, gain: 0.12 });
    return;
  }

  if (event.damageKind === 'magic') {
    playTone(ctx, { type: 'sawtooth', startFreq: 680, endFreq: 180, duration: 0.22, gain: 0.12 });
    playTone(ctx, { type: 'sine', startFreq: 140, endFreq: 55, duration: 0.2, gain: 0.22, delay: 0.04 });
  } else {
    // Physical blade slash + impact thud
    playNoiseBurst(ctx, 0.12, 0.22);
    playTone(ctx, { type: 'square', startFreq: 180, endFreq: 60, duration: 0.14, gain: 0.16 });
  }

  if (event.isCrit) {
    // Bright golden critical hit chord
    playTone(ctx, { type: 'triangle', startFreq: 523.25, endFreq: 523.25, duration: 0.28, gain: 0.14, delay: 0.08 });
    playTone(ctx, { type: 'triangle', startFreq: 783.99, endFreq: 783.99, duration: 0.3, gain: 0.14, delay: 0.14 });
    playTone(ctx, { type: 'triangle', startFreq: 1046.5, endFreq: 1046.5, duration: 0.36, gain: 0.15, delay: 0.2 });
  }
}

/** Plays exploration, economy, level-up, boss entrance, and couch reaction SFX cues. */
export function playUiSfx(kind: UiSfxKind): void {
  if (sfxMutedState) return;
  const ctx = getSharedAudioCtx();
  if (!ctx || ctx.state !== 'running') return;

  if (kind === 'level_up') {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      playTone(ctx, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: i === notes.length - 1 ? 0.52 : 0.16,
        gain: 0.15,
        delay: i * 0.085,
      });
    });
    return;
  }

  if (kind === 'dice_roll') {
    for (let i = 0; i < 4; i++) {
      playTone(ctx, {
        type: 'square',
        startFreq: 580 + i * 90,
        endFreq: 260,
        duration: 0.045,
        gain: 0.08,
        delay: i * 0.055,
      });
    }
    return;
  }

  if (kind === 'coin') {
    playTone(ctx, { type: 'sine', startFreq: 987.77, endFreq: 987.77, duration: 0.09, gain: 0.13 });
    playTone(ctx, {
      type: 'sine',
      startFreq: 1318.51,
      endFreq: 1318.51,
      duration: 0.24,
      gain: 0.14,
      delay: 0.075,
    });
    return;
  }

  if (kind === 'chest') {
    playTone(ctx, { type: 'triangle', startFreq: 392, endFreq: 587.33, duration: 0.18, gain: 0.12 });
    playTone(ctx, { type: 'sine', startFreq: 783.99, endFreq: 1046.5, duration: 0.26, gain: 0.14, delay: 0.1 });
    return;
  }

  if (kind === 'door') {
    playNoiseBurst(ctx, 0.22, 0.14);
    playTone(ctx, { type: 'sawtooth', startFreq: 95, endFreq: 52, duration: 0.24, gain: 0.11 });
    return;
  }

  if (kind === 'boss_intro') {
    playTone(ctx, { type: 'sawtooth', startFreq: 196, endFreq: 138.59, duration: 0.45, gain: 0.16 });
    playTone(ctx, { type: 'sawtooth', startFreq: 130.81, endFreq: 92.5, duration: 0.65, gain: 0.16, delay: 0.18 });
    playTone(ctx, { type: 'sine', startFreq: 68, endFreq: 42, duration: 0.72, gain: 0.2, delay: 0.12 });
    return;
  }

  // Couch reaction chirp
  playTone(ctx, { type: 'sine', startFreq: 480, endFreq: 720, duration: 0.08, gain: 0.08 });
}
