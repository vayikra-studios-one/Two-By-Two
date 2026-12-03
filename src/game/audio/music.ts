import { bell, midiToHz, pianoNote, type Ctx } from './synth';

/**
 * Background music: a slow, gentle piano piece in F major with the occasional soft
 * bell, 16 bars long, that loops exactly. It is written out as notes (not
 * recorded), so the loop point is seamless: the last bar leads straight back into
 * the first.
 */
export const TEMPO_BPM = 66;
export const BEATS_PER_BAR = 4;

interface Bar {
  /** Left hand: the bass note, then three chord tones played as a broken chord. */
  bass: number;
  tones: readonly [number, number, number];
  /** Right hand: [beat, midi note]. */
  melody: readonly (readonly [number, number])[];
}

// Chords: Fmaj7 · Am7 · Bbmaj7 · C6 · Gm7 · Dm7 · Bbmaj9 · Csus4–C, twice, with a new tune the second time.
const CHORDS: readonly Pick<Bar, 'bass' | 'tones'>[] = [
  { bass: 41, tones: [57, 60, 64] },
  { bass: 45, tones: [52, 55, 60] },
  { bass: 46, tones: [53, 57, 62] },
  { bass: 48, tones: [55, 57, 64] },
  { bass: 43, tones: [50, 53, 58] },
  { bass: 50, tones: [53, 57, 60] },
  { bass: 46, tones: [53, 60, 62] },
  { bass: 48, tones: [53, 55, 60] },
];

const TUNE_A: Bar['melody'][] = [
  [[0, 72], [1.5, 74], [2, 76]],
  [[0, 76], [2, 72]],
  [[0, 74], [1, 72], [2, 69]],
  [[0, 67], [2, 69]],
  [[0, 70], [1.5, 69], [2, 67]],
  [[0, 69], [2, 65]],
  [[0, 72], [1.5, 70], [2, 69]],
  [[0, 67], [2, 65], [3, 64]],
];
const TUNE_B: Bar['melody'][] = [
  [[0, 77], [2, 76], [3, 74]],
  [[0, 72], [1, 76], [2, 79]],
  [[0, 77], [2, 74]],
  [[0, 76], [1, 72], [2, 69]],
  [[0, 74], [2, 70]],
  [[0, 72], [1, 69], [2, 65]],
  [[0, 74], [2, 72]],
  [[0, 72], [2, 65], [3, 64]],
];

export const BARS: readonly Bar[] = [...TUNE_A, ...TUNE_B].map((melody, i) => ({ ...CHORDS[i % 8]!, melody }));

export type Instrument = 'piano' | 'bell';
export interface NoteEvent {
  /** Start, in beats from the start of the loop. */
  beat: number;
  midi: number;
  velocity: number;
  instrument: Instrument;
}

/** Every note in one pass of the loop, in time order. */
export function loopEvents(): NoteEvent[] {
  const events: NoteEvent[] = [];
  BARS.forEach((bar, i) => {
    const b0 = i * BEATS_PER_BAR;
    const [t1, t2, t3] = bar.tones;
    // Broken chord, softer than the tune.
    events.push({ beat: b0, midi: bar.bass, velocity: 0.42, instrument: 'piano' });
    for (const [dt, m] of [[0.5, t1], [1, t2], [1.5, t3], [2.5, t2], [3, t1]] as const)
      events.push({ beat: b0 + dt, midi: m, velocity: 0.16, instrument: 'piano' });
    for (const [dt, m] of bar.melody) events.push({ beat: b0 + dt, midi: m, velocity: 0.3, instrument: 'piano' });
    // A soft bell doubles the first note of every other bar.
    const first = bar.melody[0];
    if (first && i % 2 === 0) events.push({ beat: b0 + first[0], midi: first[1], velocity: 0.07, instrument: 'bell' });
  });
  return events.sort((a, b) => a.beat - b.beat);
}

export const LOOP_BEATS = BARS.length * BEATS_PER_BAR;
export const SECONDS_PER_BEAT = 60 / TEMPO_BPM;
export const LOOP_SECONDS = LOOP_BEATS * SECONDS_PER_BEAT;

/** Plays one note. Small random changes in timing and touch keep it sounding played. */
export function playNote(ctx: Ctx, out: AudioNode, t: number, e: NoteEvent): void {
  const human = (Math.random() - 0.5) * 0.016;
  const vel = e.velocity * (0.9 + Math.random() * 0.2);
  if (e.instrument === 'piano') pianoNote(ctx, out, t + human, e.midi, vel, 4);
  else bell(ctx, out, t + human, { freq: midiToHz(e.midi), gain: vel, decay: 2.2 });
}

/** How long the last notes of the loop ring on past its end (folded back onto its start). */
const TAIL_SECONDS = 5;

/**
 * Renders the loop offline (v1.3), in small chunks so the page never stalls:
 * notes are added a few bars at a time while the render is paused.
 * - `first`: one pass on its own, for the first time round after the live music
 *   (whose last notes are still ringing, so nothing is added at its start).
 * - `loop`: the same pass with the ring-out past its end folded onto its start,
 *   so it repeats seamlessly forever.
 * The sources are mono; the live reverb adds the stereo space.
 */
export async function renderLoop(sampleRate: number): Promise<{ first: AudioBuffer; loop: AudioBuffer }> {
  const len = Math.ceil(LOOP_SECONDS * sampleRate);
  const tail = Math.ceil(TAIL_SECONDS * sampleRate);
  const offline = new OfflineAudioContext(1, len + tail, sampleRate);
  const out = offline.createGain();
  out.connect(offline.destination);
  const events = loopEvents();
  const chunkBeats = 4 * BEATS_PER_BAR; // four bars at a time
  const schedule = (fromBeat: number) => {
    for (const e of events)
      if (e.beat >= fromBeat && e.beat < fromBeat + chunkBeats) playNote(offline, out, e.beat * SECONDS_PER_BEAT + 0.012, e);
  };
  schedule(0);
  for (let b = chunkBeats; b < LOOP_BEATS; b += chunkBeats) {
    const at = b * SECONDS_PER_BEAT - 0.5; // add the next bars a little before they're due
    void offline.suspend(Math.max(0, Math.floor(at * sampleRate) / sampleRate)).then(() => {
      schedule(b);
      void offline.resume();
    });
  }
  const rendered = await offline.startRendering();
  const data = rendered.getChannelData(0);
  const first = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate });
  first.copyToChannel(data.subarray(0, len), 0);
  const looped = data.slice(0, len);
  for (let i = 0; i < tail; i++) looped[i]! += data[len + i]!;
  const loop = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate });
  loop.copyToChannel(looped, 0);
  return { first, loop };
}

/**
 * Background music (v1.3). It starts at once, played note by note from a timer
 * with a generous lookahead, while the whole loop is rendered in the background.
 * At the next loop boundary after that's ready, it switches to playing the
 * rendered loop on repeat, which runs entirely on the audio thread: no timer and
 * no new audio nodes, so nothing on the page can make it stutter.
 *
 * Earlier versions only had the live player, with a 0.3 s lookahead, creating
 * around 25 audio nodes a second. Any pause on the page longer than 0.3 s (a
 * garbage collection, a heavy redraw, a busy computer) made notes late, which is
 * heard as stutter.
 */
export class MusicPlayer {
  private static readonly LOOKAHEAD = 1.0;
  private readonly events = loopEvents();
  private timer = 0;
  private loopStart = 0;
  private next = 0;
  /** Live notes are scheduled only before this time (set when the rendered loop takes over). */
  private liveUntil = Infinity;
  private rendered: Promise<{ first: AudioBuffer; loop: AudioBuffer }> | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private wanted = false;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
  ) {}

  get playing(): boolean {
    return this.wanted;
  }

  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    const done = this.rendered;
    if (done) {
      // Already rendered (music switched off and on again): play it straight away.
      void done.then((b) => this.wanted && this.sources.length === 0 && this.playRendered(b, this.ctx.currentTime + 0.05));
      return;
    }
    this.startLive();
    this.rendered = renderLoop(this.ctx.sampleRate);
    void this.rendered.then((b) => {
      if (!this.wanted || this.sources.length > 0) return;
      // Take over at the next loop boundary that is safely in the future.
      let at = this.loopStart;
      while (at < this.ctx.currentTime + MusicPlayer.LOOKAHEAD + 0.2) at += LOOP_SECONDS;
      this.liveUntil = at;
      this.playRendered(b, at);
    });
  }

  stop(): void {
    this.wanted = false;
    window.clearInterval(this.timer);
    this.timer = 0;
    // Let the fade-out (on the music bus) finish before stopping.
    for (const s of this.sources) s.stop(this.ctx.currentTime + 0.7);
    this.sources = [];
  }

  private playRendered(b: { first: AudioBuffer; loop: AudioBuffer }, at: number): void {
    const first = this.ctx.createBufferSource();
    first.buffer = b.first;
    first.connect(this.out);
    first.start(at);
    const loop = this.ctx.createBufferSource();
    loop.buffer = b.loop;
    loop.loop = true;
    loop.connect(this.out);
    loop.start(at + b.first.duration);
    this.sources = [first, loop];
  }

  private startLive(): void {
    this.loopStart = this.ctx.currentTime + 0.15;
    this.next = 0;
    this.liveUntil = Infinity;
    this.timer = window.setInterval(() => this.scheduleLive(), 100);
    this.scheduleLive();
  }

  private scheduleLive(): void {
    const horizon = Math.min(this.ctx.currentTime + MusicPlayer.LOOKAHEAD, this.liveUntil);
    for (;;) {
      if (this.loopStart >= this.liveUntil) {
        window.clearInterval(this.timer); // the rendered loop has taken over
        this.timer = 0;
        return;
      }
      const e = this.events[this.next]!;
      const t = this.loopStart + e.beat * SECONDS_PER_BEAT;
      if (t >= horizon) return;
      // Skip notes that are already late (e.g. after the tab slept) rather than bunching them up.
      if (t >= this.ctx.currentTime - 0.05) playNote(this.ctx, this.out, t, e);
      this.next++;
      if (this.next >= this.events.length) {
        this.next = 0;
        this.loopStart += LOOP_SECONDS;
      }
    }
  }
}
