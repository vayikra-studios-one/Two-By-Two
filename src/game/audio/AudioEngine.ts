import { ANIMAL_CALLS, CALL_LEVEL } from './animals';
import { MusicPlayer } from './music';
import { reverbImpulse } from './synth';
import { buttonSound, difficultySound, pushSound, struggleWonSound, wolfCatchSound } from './uiSounds';

const STORAGE_KEY = 'two-by-two.audio';
const MUSIC_LEVEL = 0.2;
const SFX_LEVEL = 0.75;

interface Settings {
  music: boolean;
  sfx: boolean;
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      return { music: s.music !== false, sfx: s.sfx !== false };
    }
  } catch {
    /* storage unavailable: use defaults */
  }
  return { music: true, sfx: true };
}

/**
 * All game audio. Sounds are synthesised on the fly (no audio files). Browsers only
 * allow sound after the player interacts with the page, so the audio context is
 * created on the first tap, click or key press, and the music starts then.
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private music: MusicPlayer | null = null;
  private lastAnimal = 0;
  readonly settings: Settings = loadSettings();
  private listeners: (() => void)[] = [];

  /** Call once at start-up. */
  init(): void {
    const unlock = () => {
      this.ensureContext();
      if (this.ctx?.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    // Go quiet while the tab is hidden; pick up where it left off on return.
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;

      // master → gentle compressor → speakers
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 3;
      comp.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(comp);

      const reverb = ctx.createConvolver();
      reverb.buffer = reverbImpulse(ctx);
      reverb.connect(master);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.settings.sfx ? SFX_LEVEL : 0;
      this.sfxBus.connect(master);
      const sfxSend = ctx.createGain();
      sfxSend.gain.value = 0.12;
      this.sfxBus.connect(sfxSend).connect(reverb);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;
      // Roll off the top so the music sits softly behind the game.
      const soft = ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 4200;
      this.musicBus.connect(soft).connect(master);
      const musicSend = ctx.createGain();
      musicSend.gain.value = 0.4;
      soft.connect(musicSend).connect(reverb);

      this.music = new MusicPlayer(ctx, this.musicBus);
    }
    if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
    if (this.settings.music) this.startMusic();
    return this.ctx;
  }

  private startMusic(): void {
    if (!this.ctx || !this.music || this.music.playing) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(0, now);
    this.musicBus.gain.linearRampToValueAtTime(MUSIC_LEVEL, now + 3); // fade in
    this.music.start();
  }

  private stopMusic(): void {
    if (!this.ctx || !this.music) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, now);
    this.musicBus.gain.linearRampToValueAtTime(0, now + 0.6); // fade out
    this.music.stop();
  }

  setMusic(on: boolean): void {
    this.settings.music = on;
    this.save();
    if (on) this.ensureContext();
    else this.stopMusic();
  }

  setSfx(on: boolean): void {
    this.settings.sfx = on;
    this.save();
    // When turning off, let the closing sound finish first.
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? SFX_LEVEL : 0, this.ctx.currentTime + (on ? 0 : 0.45), 0.02);
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      /* not saved: settings last for this visit only */
    }
    this.listeners.forEach((fn) => fn());
  }

  /** Runs a sound now if sound effects are on and audio is available. */
  private play(fn: (ctx: AudioContext, out: AudioNode, t: number) => void): void {
    if (!this.settings.sfx) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    fn(ctx, this.sfxBus, ctx.currentTime + 0.01);
  }

  /** The animal's own call, slightly varied each time. */
  animal(species: string): void {
    const call = ANIMAL_CALLS[species];
    if (!call) return;
    // Rapid repeat taps don't stack up into a din.
    const now = performance.now();
    if (now - this.lastAnimal < 150) return;
    this.lastAnimal = now;
    const pitch = 0.94 + Math.random() * 0.12;
    this.play((ctx, out, t) => {
      const level = ctx.createGain();
      level.gain.value = CALL_LEVEL[species] ?? 1;
      level.connect(out);
      call(ctx, level, t, pitch);
      // Let go of the level node once the call has finished.
      window.setTimeout(() => level.disconnect(), 1500);
    });
  }

  /** Menu button pressed: rising for opening/choosing, falling for closing. */
  button(direction: 'up' | 'down'): void {
    this.play((ctx, out, t) => buttonSound(ctx, out, t, direction));
  }

  /** Power struggle: each push, and winning it. (Its start plays the ally's own call.) */
  push(progress: number): void {
    this.play((ctx, out, t) => pushSound(ctx, out, t, Math.max(0, Math.min(1, progress))));
  }

  /** A wolf catches an animal: a snarl and a snap of the jaws. */
  wolfCatch(): void {
    this.play((ctx, out, t) => wolfCatchSound(ctx, out, t));
  }

  struggleWon(): void {
    this.play((ctx, out, t) => struggleWonSound(ctx, out, t));
  }

  difficulty(d: string): void {
    this.play((ctx, out, t) => difficultySound(ctx, out, t, d));
  }
}

export const audio = new AudioEngine();
