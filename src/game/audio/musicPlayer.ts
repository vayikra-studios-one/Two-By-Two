import { loopEvents, LOOP_SECONDS, playNote, SECONDS_PER_BEAT } from './music';
import { MUSIC_FILE_GAIN, MUSIC_LOOP_START_S, MUSIC_MP3_BASE64, MUSIC_PERIOD_S } from './musicLoop.generated';

/** Decodes the pre-rendered music (v1.32) from its base64 MP3. */
function decodeMusic(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const bin = atob(MUSIC_MP3_BASE64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // The callback form, which older Safari needs (it has no promise form).
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(bytes.buffer, resolve, reject) as Promise<AudioBuffer> | undefined;
    p?.catch(() => {}); // the callbacks above report the result
  });
}

/**
 * Background music.
 *
 * v1.32: the loop is pre-rendered at build time (scripts/render_music/render.cjs)
 * and shipped as a small MP3. The game decodes it once and plays it on repeat
 * with one looping source, so it costs almost nothing while playing.
 *
 * Before, the game rendered the loop itself in the background (v1.3), playing it
 * note by note (about 180 oscillators and filters at a time) until that was done.
 * On phones the two together could overload the audio thread for the first
 * seconds after opening, which is heard as crackle and static. The note-by-note
 * player is kept only as a fallback if the MP3 can't be decoded.
 *
 * The file holds the periodic loop from its start plus 2 s more, so the source
 * loops between 1 s and 1 s + one period: the same moment of the music at both
 * ends, clear of the MP3 padding, so the join is seamless.
 */
export class MusicPlayer {
  private static readonly LOOKAHEAD = 1.0;
  private readonly events = loopEvents();
  private timer = 0;
  private loopStart = 0;
  private next = 0;
  private decoded: Promise<AudioBuffer> | null = null;
  private failed = false;
  private source: AudioBufferSourceNode | null = null;
  private wanted = false;
  private readonly level: GainNode;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
  ) {
    this.level = ctx.createGain();
    this.level.gain.value = 1 / MUSIC_FILE_GAIN; // the file is stored at half level
    this.level.connect(out);
  }

  get playing(): boolean {
    return this.wanted;
  }

  /** What the music is playing from, for the audio check panel. */
  get mode(): 'file' | 'live' | 'loading' | 'off' {
    if (!this.wanted) return 'off';
    if (this.source) return 'file';
    return this.timer ? 'live' : 'loading';
  }

  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    if (this.failed) {
      this.startLive();
      return;
    }
    this.decoded ??= decodeMusic(this.ctx);
    this.decoded.then(
      (buf) => {
        if (this.wanted && !this.source) this.playFile(buf);
      },
      () => {
        this.failed = true;
        if (this.wanted && !this.timer) this.startLive();
      },
    );
  }

  stop(): void {
    this.wanted = false;
    window.clearInterval(this.timer);
    this.timer = 0;
    // Let the fade-out (on the music bus) finish before stopping.
    this.source?.stop(this.ctx.currentTime + 0.7);
    this.source = null;
  }

  private playFile(buf: AudioBuffer): void {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = MUSIC_LOOP_START_S;
    src.loopEnd = MUSIC_LOOP_START_S + MUSIC_PERIOD_S; // the file's exact period
    src.connect(this.level);
    src.start(this.ctx.currentTime + 0.05);
    this.source = src;
  }

  private startLive(): void {
    this.loopStart = this.ctx.currentTime + 0.15;
    this.next = 0;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.scheduleLive(), 100);
    this.scheduleLive();
  }

  private scheduleLive(): void {
    const horizon = this.ctx.currentTime + MusicPlayer.LOOKAHEAD;
    for (;;) {
      const e = this.events[this.next]!;
      const t = this.loopStart + e.beat * SECONDS_PER_BEAT;
      if (t >= horizon) return;
      // Skip notes that are already late (e.g. after the tab slept) rather than bunching them up.
      // Live notes go straight to the bus, not through the half-level file gain.
      if (t >= this.ctx.currentTime - 0.05) playNote(this.ctx, this.out, t, e);
      this.next++;
      if (this.next >= this.events.length) {
        this.next = 0;
        this.loopStart += LOOP_SECONDS;
      }
    }
  }
}
