import { getSharedAudioCtx } from './sfx.js';

export type BgmTrack = 'town' | 'explore' | 'boss' | null;

const TRACK_PATTERNS: Record<
  Exclude<BgmTrack, null>,
  { tempoMs: number; wave: OscillatorType; bassWave: OscillatorType; notes: number[]; bass: number[] }
> = {
  town: {
    tempoMs: 460,
    wave: 'triangle',
    bassWave: 'sine',
    notes: [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66],
    bass: [130.81, 130.81, 196.0, 196.0, 174.61, 174.61, 196.0, 196.0],
  },
  explore: {
    tempoMs: 620,
    wave: 'sine',
    bassWave: 'triangle',
    notes: [220.0, 0, 261.63, 246.94, 0, 196.0, 220.0, 0],
    bass: [110.0, 110.0, 87.31, 87.31, 98.0, 98.0, 82.41, 82.41],
  },
  boss: {
    tempoMs: 280,
    wave: 'sawtooth',
    bassWave: 'square',
    notes: [220.0, 233.08, 261.63, 220.0, 329.63, 311.13, 261.63, 233.08],
    bass: [110.0, 110.0, 110.0, 110.0, 87.31, 87.31, 98.0, 103.83],
  },
};

const NORMAL_GAIN = 0.045;
const DUCKED_GAIN = 0.009;

/**
 * Lightweight step-sequenced Web Audio background music controller.
 * Smoothly ducks volume during AI DM TTS playback and respects independent mute.
 */
export class BgmController {
  private readonly getCtx: () => AudioContext | null;
  private track: BgmTrack = null;
  private muted = false;
  private unlocked = false;
  private ducked = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private masterGain: GainNode | null = null;
  private stepIdx = 0;

  constructor(getCtx: () => AudioContext | null = getSharedAudioCtx) {
    this.getCtx = getCtx;
  }

  getTrack(): BgmTrack {
    return this.track;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isDucked(): boolean {
    return this.ducked;
  }

  isPlaying(): boolean {
    return this.timer !== null;
  }

  setUnlocked(unlocked: boolean): void {
    this.unlocked = unlocked;
    this.syncPlayback();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncPlayback();
  }

  setTrack(track: BgmTrack): void {
    if (this.track === track) return;
    this.track = track;
    this.stopScheduler();
    this.syncPlayback();
  }

  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    const ctx = this.getCtx();
    if (!ctx || !this.masterGain) return;
    const target = ducked ? DUCKED_GAIN : NORMAL_GAIN;
    try {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + 0.12);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  private ensureMasterGain(ctx: AudioContext): GainNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.ducked ? DUCKED_GAIN : NORMAL_GAIN;
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  private stopScheduler(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private syncPlayback(): void {
    if (!this.unlocked || this.muted || !this.track) {
      this.stopScheduler();
      return;
    }
    if (this.timer !== null) return;
    const ctx = this.getCtx();
    if (!ctx || ctx.state !== 'running') return;

    const pattern = TRACK_PATTERNS[this.track];
    const master = this.ensureMasterGain(ctx);
    this.setDucked(this.ducked);
    this.stepIdx = 0;

    const playStep = () => {
      if (!this.unlocked || this.muted || !this.track) return;
      const curCtx = this.getCtx();
      if (!curCtx || curCtx.state !== 'running') return;
      const now = curCtx.currentTime;
      const note = pattern.notes[this.stepIdx % pattern.notes.length] ?? 0;
      const bass = pattern.bass[this.stepIdx % pattern.bass.length] ?? 0;
      const dur = pattern.tempoMs / 1000;

      if (note > 0) {
        const osc = curCtx.createOscillator();
        const env = curCtx.createGain();
        osc.type = pattern.wave;
        osc.frequency.setValueAtTime(note, now);
        env.gain.setValueAtTime(0.001, now);
        env.gain.linearRampToValueAtTime(0.55, now + 0.02);
        env.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
        osc.connect(env);
        env.connect(master);
        osc.start(now);
        osc.stop(now + dur * 0.95);
      }

      if (bass > 0 && this.stepIdx % 2 === 0) {
        const bOsc = curCtx.createOscillator();
        const bEnv = curCtx.createGain();
        bOsc.type = pattern.bassWave;
        bOsc.frequency.setValueAtTime(bass, now);
        bEnv.gain.setValueAtTime(0.001, now);
        bEnv.gain.linearRampToValueAtTime(0.38, now + 0.03);
        bEnv.gain.exponentialRampToValueAtTime(0.001, now + dur * 1.7);
        bOsc.connect(bEnv);
        bEnv.connect(master);
        bOsc.start(now);
        bOsc.stop(now + dur * 1.75);
      }

      this.stepIdx += 1;
    };

    playStep();
    this.timer = setInterval(playStep, pattern.tempoMs);
  }

  dispose(): void {
    this.stopScheduler();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore disconnect failures during teardown
      }
      this.masterGain = null;
    }
  }
}
