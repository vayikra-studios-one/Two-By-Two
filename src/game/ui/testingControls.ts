/**
 * The testing build's extra controls (v1.57): the question card's ✕, shown by Ui
 * after a wrong answer. Only used inside `if (TESTING)`, so the live build has none of it.
 * (v1.57's settings gear and the One-Touch / Free Swipe choice were folded into one
 * way of swiping in v1.58: see BoardScene.)
 */
import { audio } from '../audio/AudioEngine';
import { icon } from './icons';
import { noise, voice } from '../audio/synth';

export function mountTestingControls(ui: { closeReview: () => void }): void {
  const close = document.createElement('button');
  close.id = 'question-close';
  close.type = 'button';
  close.className = 'wood-btn q-close';
  close.setAttribute('aria-label', 'Close the question and go back to your animals');
  close.dataset.sfx = 'none';
  close.innerHTML = icon('close');
  close.hidden = true;
  document.querySelector('.question-panel')!.append(close);
  close.addEventListener('click', (e) => {
    e.stopPropagation(); // not a tap on the card, which asks a new question
    audio.popClose();
    ui.closeReview();
  });
}

/**
 * v1.59: the ark pictures' front water (start screen and level complete card) rises
 * over the bottom of the hull, so the ark sits in the waves rather than above them.
 * The wave keeps rolling as before.
 */
export function raiseArkWater(): void {
  document.querySelectorAll<SVGPathElement>('.win-scene .ws-front path').forEach((p) => {
    p.setAttribute('d', (p.getAttribute('d') ?? '').replace('M-80 94', 'M-80 83'));
  });
  // v1.60: the lighter back wave rises too, so its crests show above the front wave.
  document.querySelectorAll<SVGPathElement>('.win-scene .ws-back path').forEach((p) => {
    p.setAttribute('d', (p.getAttribute('d') ?? '').replace('M-80 86', 'M-80 78'));
  });
}

/**
 * Easter egg (v1.60): tapping the start screen's ark ten times brings out the sun
 * (a clear sky, few clouds, lighter water, no rain); ten more taps bring the rain
 * back. Once found, a single tap switches. Remembered between visits; Reset
 * progress brings the rain back and makes it ten taps again (v1.63).
 */
const SUNNY_KEY = 'two-by-two:sunny';
const TAPS = 10;

export function mountSunnyEgg(): void {
  const scenery = document.getElementById('scenery');
  const ark = document.querySelector<SVGSVGElement>('.menu-ark');
  if (!scenery || !ark) return;
  let saved = { sunny: false, found: false };
  try {
    const raw = JSON.parse(localStorage.getItem(SUNNY_KEY) ?? '{}') as { sunny?: unknown; found?: unknown };
    saved = { sunny: raw.sunny === true, found: raw.found === true };
  } catch {
    /* no storage */
  }
  const store = () => {
    try {
      localStorage.setItem(SUNNY_KEY, JSON.stringify(saved));
    } catch {
      /* kept for this visit */
    }
  };
  const apply = () => scenery.classList.toggle('sunny', saved.sunny);
  apply();

  let taps = 0;
  ark.style.cursor = 'pointer';
  ark.addEventListener('click', () => {
    jiggle(ark);
    bwoop(taps);
    taps += 1;
    if (!saved.found && taps < TAPS) return;
    taps = 0;
    saved = { sunny: !saved.sunny, found: true };
    store();
    apply();
    // v1.61: only the change to sunshine sparkles; going back to rain is quiet.
    if (saved.sunny) audio.sparkle(true);
  });
  idleJiggles(ark);
  // Reset progress: back to the rainy sky, and ten taps again next time (v1.63).
  document.getElementById('btn-reset-confirm')?.addEventListener('click', () => {
    taps = 0;
    saved = { sunny: false, found: false };
    store();
    apply();
  });
}

/**
 * v1.61: the squash-and-stretch a selected animal does (squash.ts's shape), once.
 * v1.64: only the ark itself squashes, standing on its keel; the water stays put.
 * The ark's drawing is wrapped once in its own group so the squash and the ark's
 * rocking (on the outer group) don't fight over one transform.
 */
function jiggle(ark: SVGSVGElement): void {
  const body = arkBody(ark);
  if (!body) return;
  body.classList.remove('ark-tap');
  void body.getBoundingClientRect(); // restart the animation
  body.classList.add('ark-tap');
}

function arkBody(ark: SVGSVGElement): SVGGElement | null {
  const existing = ark.querySelector<SVGGElement>('.ark-squash');
  if (existing) return existing;
  const rock = ark.querySelector<SVGGElement>('.ws-ark');
  if (!rock) return null;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'ark-squash');
  while (rock.firstChild) g.appendChild(rock.firstChild);
  rock.appendChild(g);
  // Room above the picture for the stretch (the mast would otherwise be clipped).
  ark.querySelector('clipPath rect')?.setAttribute('y', '-24');
  ark.querySelector('clipPath rect')?.setAttribute('height', '128');
  ark.style.overflow = 'visible';
  return g;
}

/**
 * v1.61: a press on the ark goes "bwoop": a round bubble that swells up in pitch,
 * then pops, a little higher with each press towards the tenth. Played straight to
 * the speakers at the sound effects' level, and only when sound effects are on.
 */
function bwoop(press: number): void {
  const ctx = audio.context;
  if (!ctx || !audio.settings.sfx) return;
  const out = ctx.createGain();
  out.gain.value = 0.68; // the sound effects bus and master together
  out.connect(ctx.destination);
  const t = ctx.currentTime + 0.01;
  const f = 210 * (1 + 0.045 * Math.min(press, 9)) * (0.97 + Math.random() * 0.06);
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, f], [0.1, f * 2.1], [0.16, f * 1.9]], dur: 0.17, attack: 0.008, release: 0.08, gain: 0.26 });
  voice(ctx, out, t, { wave: 'triangle', pitch: [[0, f / 2], [0.1, f * 1.05]], dur: 0.12, attack: 0.008, release: 0.06, gain: 0.08 });
  noise(ctx, out, t + 0.13, { dur: 0.05, gain: 0.05, type: 'bandpass', freq: [[0, 1800], [0.05, 3200]], q: 4, attack: 0.002 });
  voice(ctx, out, t + 0.14, { wave: 'sine', pitch: [[0, f * 3.2], [0.04, f * 3.8]], dur: 0.045, attack: 0.002, release: 0.03, gain: 0.07 });
  window.setTimeout(() => out.disconnect(), 600);
}

/**
 * v1.61: left alone, the start screen's ark gives a jiggle now and then (every
 * 8–16 s, less often than the animals' idle moves) and sends a water ripple out
 * round itself: the v1.16 retry ripple's two rings, water-blue and white.
 */
function idleJiggles(ark: SVGSVGElement): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const panel = ark.parentElement!;
  const ripple = document.createElement('span');
  ripple.className = 'ark-ripple';
  ripple.innerHTML = '<i></i><i></i>';
  ripple.setAttribute('aria-hidden', 'true');
  panel.insertBefore(ripple, ark);
  let last = performance.now();
  ark.addEventListener('click', () => (last = performance.now()));
  const next = () => window.setTimeout(tick, 8000 + Math.random() * 8000);
  const tick = () => {
    const menu = document.getElementById('menu');
    const quiet = performance.now() - last > 4000; // not while it's being tapped
    if (menu && !menu.hidden && !document.hidden && quiet) {
      jiggle(ark);
      // Centre the ripple on the ark (its hull at the waterline).
      const a = ark.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      ripple.style.left = `${a.left - p.left + a.width / 2}px`;
      ripple.style.top = `${a.top - p.top + panel.scrollTop + a.height * 0.78}px`;
      ripple.classList.remove('go');
      void ripple.getBoundingClientRect();
      ripple.classList.add('go');
    }
    next();
  };
  next();
}
