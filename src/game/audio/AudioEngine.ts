import { ANIMAL_CALLS, CALL_LEVEL } from './animals';
import { MusicPlayer } from './musicPlayer';
import { chirpSound, rustleSound, thunderSound, windSound } from './ambienceSounds';
import { reverbImpulse } from './synth';
import {
  bumpSound,
  buttonSound,
  difficultySound,
  gateClearSound,
  pairChimeSound,
  pushSound,
  retrySound,
  sparkleSound,
  stepSound,
  struggleWonSound,
  unlockFanfareSound,
  unlockShingSound,
  wolfCatchSound,
  wolfWakeSound,
  popCloseSound,
  twinkleSound,
  growlSound,
} from './uiSounds';

const STORAGE_KEY = 'two-by-two.audio';
const MUSIC_LEVEL = 0.2;
const SFX_LEVEL = 0.75;
/** Hidden for longer than this, the audio is rebuilt on return (v1.32). */
const LONG_AWAY_MS = 5 * 60 * 1000;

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
  private stepFoot = false;
  readonly settings: Settings = loadSettings();
  private listeners: (() => void)[] = [];
  private hiddenAt = 0;
  /** How many times the audio has been rebuilt (shown in the audio check panel). */
  restarts = 0;

  /** Call once at start-up. */
  init(): void {
    // Every tap or key press makes sure audio is running. Not only the first:
    // iOS stops the audio for calls, Siri and alarms ("interrupted") and only
    // lets it start again from a tap (v1.32).
    const unlock = () => {
      this.ensureContext();
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    // Go quiet while the tab is hidden; pick up where it left off on return.
    // After a long time away (the computer may have slept) start the audio
    // afresh instead, in case the output device changed meanwhile (v1.32).
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.hiddenAt = performance.now();
        void this.ctx.suspend();
      } else if (performance.now() - this.hiddenAt > LONG_AWAY_MS) this.restart();
      else void this.ctx.resume();
    });
    // Headphones plugged in, Bluetooth connecting, a different output chosen:
    // the device's sample rate can change under a running context, which some
    // browsers then play with crackle or distortion until it's rebuilt (v1.32).
    let deviceTimer = 0;
    navigator.mediaDevices?.addEventListener?.('devicechange', () => {
      window.clearTimeout(deviceTimer);
      deviceTimer = window.setTimeout(() => this.restart(), 500);
    });
  }

  /**
   * Throws the audio context away and builds a new one (v1.32), as if the page
   * had just been opened: music starts again from the top with its fade-in.
   */
  restart(): void {
    const old = this.ctx;
    if (!old) return;
    this.music?.stop();
    this.music = null;
    this.ctx = null;
    void old.close().catch(() => {});
    this.restarts++;
    this.ensureContext();
    this.listeners.forEach((fn) => fn());
  }

  /** The running audio context, if any (read by the testing build's audio check). */
  get context(): AudioContext | null {
    return this.ctx;
  }

  /** What the music is playing from (read by the testing build's audio check). */
  get musicMode(): string {
    return this.music?.mode ?? 'off';
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      // Phones get a slightly bigger audio buffer: a few ms more delay on taps,
      // much less risk of crackle when the phone is busy (v1.32).
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      let ctx: AudioContext;
      try {
        ctx = new Ctor({ latencyHint: coarse ? 'balanced' : 'interactive' });
      } catch {
        ctx = new Ctor(); // older Safari takes no options
      }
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
    // 'suspended', or iOS's 'interrupted' after a call or alarm.
    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !document.hidden) void this.ctx.resume();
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

  /** An animal steps onto the next square (v1.13). Alternate feet sound slightly different. */
  step(): void {
    this.stepFoot = !this.stepFoot;
    const pitch = (this.stepFoot ? 1.04 : 0.96) * (0.95 + Math.random() * 0.1);
    this.play((ctx, out, t) => stepSound(ctx, out, t, pitch));
  }

  /** A difficulty unlocked mid-level (v1.18): a brief shing. */
  unlockShing(): void {
    this.play((ctx, out, t) => unlockShingSound(ctx, out, t));
  }

  /** The new-difficulty celebration after the level (v1.18). */
  unlockFanfare(): void {
    this.play((ctx, out, t) => unlockFanfareSound(ctx, out, t));
  }

  /**
   * Thunder for the storm levels (v1.31), starting `delay` seconds from now so it
   * can land exactly on a lightning flash; `secondFlash` is the gap to the next.
   */
  thunder(delay = 0, secondFlash?: number): void {
    this.play((ctx, out, t) => thunderSound(ctx, out, t + Math.max(0, delay), secondFlash));
  }

  /**
   * The everyday button sound (v1.44): the same bubbly pop and squish as choosing
   * a difficulty, at a middle pitch with a touch of variety. Replaces the v0.8
   * click-and-rising-ting everywhere it was used.
   */
  pop(): void {
    this.play((ctx, out, t) => difficultySound(ctx, out, t, Math.random() < 0.5 ? 'medium' : 'easy'));
  }

  /** Closing with a pop (v1.45): the question log's ✕, Esc and un-favouriting. */
  popClose(): void {
    this.play((ctx, out, t) => popCloseSound(ctx, out, t));
  }

  /** Favouriting a question (v1.37). */
  twinkle(): void {
    this.play((ctx, out, t) => twinkleSound(ctx, out, t));
  }

  /** A wolf growling at an animal within 3 tiles (v1.33). */
  growl(): void {
    this.play((ctx, out, t) => growlSound(ctx, out, t));
  }

  /** Calm-level ambience (v1.31): a bird, a gust of wind or rustling leaves. */
  ambient(kind: 'chirp' | 'wind' | 'rustle', delay = 0): void {
    const fn = kind === 'chirp' ? chirpSound : kind === 'wind' ? windSound : rustleSound;
    this.play((ctx, out, t) => fn(ctx, out, t + Math.max(0, delay)));
  }

  /** A question gate cleared (v1.17). */
  gateClear(): void {
    this.play((ctx, out, t) => gateClearSound(ctx, out, t));
  }

  /** Retrying a level (v1.16). */
  retry(): void {
    this.play((ctx, out, t) => retrySound(ctx, out, t));
  }

  /** Two animals become a pair (v1.14). */
  pairChime(): void {
    this.play((ctx, out, t) => pairChimeSound(ctx, out, t));
  }

  /** Walking into a wall or a blocked square (v1.14). */
  bump(): void {
    this.play((ctx, out, t) => bumpSound(ctx, out, t));
  }

  /** Sparks at the ark door; `grand` when everyone is aboard (v1.14). */
  sparkle(grand = false): void {
    this.play((ctx, out, t) => sparkleSound(ctx, out, t, grand));
  }

  /** A sleeping wolf wakes and starts to chase (v1.13). */
  wolfWake(): void {
    this.play((ctx, out, t) => wolfWakeSound(ctx, out, t));
  }

  struggleWon(): void {
    this.play((ctx, out, t) => struggleWonSound(ctx, out, t));
  }

  difficulty(d: string): void {
    this.play((ctx, out, t) => difficultySound(ctx, out, t, d));
  }
}

export const audio = new AudioEngine();
