import { audio } from '../audio/AudioEngine';

/**
 * Audio check panel (v1.32), for testing sound on phones where there's no
 * developer console: add ?audiocheck to the address. A small box in the corner
 * shows the audio context's state, sample rate, latency and what the music is
 * playing from, with a button that rebuilds the audio from scratch. If crackle
 * stops after "Restart audio", the fault was in the running context (device or
 * browser side) rather than in the sounds themselves.
 */
/** Numbers for the panel (moved here from AudioEngine in v1.54, so the live build has none of it). */
function diagnostics(): Record<string, string | number> {
  const c = audio.context;
  if (!c) return { state: 'not started (tap to start)' };
  const ms = (x: number | undefined) => (x === undefined ? 'n/a' : `${Math.round(x * 1000)} ms`);
  return {
    state: c.state,
    'sample rate': c.sampleRate,
    'base latency': ms(c.baseLatency),
    'output latency': ms((c as AudioContext & { outputLatency?: number }).outputLatency),
    'audio time': `${c.currentTime.toFixed(1)} s`,
    music: audio.musicMode,
    restarts: audio.restarts,
  };
}

export function mountAudioCheck(onClose: () => void = () => {}): void {
  const box = document.createElement('div');
  box.setAttribute('style', [
    'position:fixed', 'left:8px', 'bottom:8px', 'z-index:9999', 'padding:8px 10px', 'border-radius:10px',
    'background:rgba(20,24,28,0.86)', 'color:#e8f0f2', 'font:12px/1.45 ui-monospace,Menlo,monospace',
    'max-width:60vw', 'pointer-events:auto',
  ].join(';'));
  const text = document.createElement('div');
  const btn = document.createElement('button');
  btn.textContent = 'Restart audio';
  btn.setAttribute('style', 'margin-top:6px;font:inherit;padding:4px 8px;border-radius:6px;border:0;background:#f3dba4;color:#3a2a14');
  btn.addEventListener('click', () => audio.restart());
  const close = document.createElement('button');
  close.textContent = 'Close';
  close.setAttribute('style', 'margin:6px 0 0 6px;font:inherit;padding:4px 8px;border-radius:6px;border:0;background:#56626a;color:#e8f0f2');
  box.append(text, btn, close);
  document.body.append(box);
  const draw = () => {
    text.textContent = '';
    for (const [k, v] of Object.entries(diagnostics())) {
      const line = document.createElement('div');
      line.textContent = `${k}: ${v}`;
      text.append(line);
    }
  };
  draw();
  const timer = window.setInterval(draw, 500);
  close.addEventListener('click', () => {
    window.clearInterval(timer);
    box.remove();
    onClose();
  });
}
