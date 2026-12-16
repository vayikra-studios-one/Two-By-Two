/**
 * Styles only the testing build uses (v1.54): the "TESTING" tag and the Testing
 * tools' card. Added by main.ts inside `if (TESTING)`, so the live build has none of it.
 */
export const TESTING_CSS = `
.testing-build #menu .menu-tools { background: #fbf3e2; border-radius: 14px; padding: 10px 12px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2); }
.build-tag { position: fixed; right: 8px; bottom: 8px; z-index: 9000; padding: 3px 8px; border-radius: 999px; background: #c0392b; color: #fff; font: 700 11px/1.4 system-ui, sans-serif; letter-spacing: 1.2px; pointer-events: none; opacity: 0.85; }
/* v1.38: the Testing box keeps a card of its own on the see-through panel. */
/* v1.56: the keyboard legend sits in the bottom right corner (clear of the TESTING tag).
   v1.57: pinned there by its bottom edge only, at its own size. */
.testing-build #keys.key-legend { top: auto !important; bottom: calc(36px + env(safe-area-inset-bottom, 0px)); height: auto; max-height: none; }

/* v1.57: ☰ in the top right corner, ↻ just under it; the title stays centred. */
.testing-build #hud { position: relative; box-sizing: border-box; min-height: calc(var(--safe-top) + 110px); padding-left: 72px; padding-right: 72px; align-items: flex-start; }
.testing-build #btn-menu { position: absolute; right: 14px; top: calc(10px + var(--safe-top)); }
.testing-build #btn-restart { position: absolute; right: 14px; top: calc(62px + var(--safe-top)); }
/* The quick wheel fans round the top-right corner now (music, sound, exit), 140 px out
   so the buttons clear ↻ under the ☰. */
.testing-build .quick-wheel { left: auto; right: 0; }
.testing-build .qw-btn { left: auto; right: 14px; }
.testing-build .qw-btn[data-toggle='music'] { --a: 12deg !important; }
.testing-build .qw-btn[data-toggle='sfx'] { --a: 43deg !important; }
.testing-build #wheel-exit { --a: 74deg !important; }
.testing-build .qw-disc { left: -200px; top: -200px; width: 400px; height: 400px; }
.testing-build .quick-wheel.open .qw-btn {
  transform: translate(calc(38px - cos(var(--a)) * 140px), calc(sin(var(--a)) * 140px - 34px - var(--safe-top, 0px))) scale(1); }
/* v1.60: the wheel's buttons sit above everything (the title, ↻, the legend) but the ☰ itself. */
.testing-build.wheel-open #hud { z-index: auto; }
.testing-build .quick-wheel { z-index: 46; }
.testing-build #btn-menu { z-index: 47; }
/* v1.58: the whole screen darkens while the wheel is open (the level is paused);
   only ☰ (now ✕) stays bright above it. */
.testing-build .quick-wheel::before { content: ''; position: fixed; inset: 0; background: rgba(8, 28, 36, 0.6); opacity: 0; transition: opacity 0.22s; pointer-events: none; }
.testing-build .quick-wheel.open::before { opacity: 1; }
.testing-build.wheel-open .hud-title, .testing-build.wheel-open #btn-restart { opacity: 0.3; pointer-events: none; transition: opacity 0.22s; }

/* v1.57: the question card's ✕, in the top right corner over the padding, so nothing moves. */
.q-close { position: absolute; top: 10px; right: 10px; width: 38px; height: 38px; border-radius: 10px; }
.q-close svg { width: 20px; height: 20px; }
.q-close[hidden] { display: none; }

/* v1.57: no "Press P to resume". */
.pause-hint { display: none; }

/* v1.57, Questions: the count in bold with the number coloured; a green "+ New collection". */
.log-count-main { color: var(--ink); }
.log-found { font-weight: 800; transition: color 0.3s; }
.log-found.gold { color: #d9a21b; text-shadow: 0 0 6px rgba(255, 210, 80, 0.9), 0 1px 0 #8a5a12; animation: wu-gold 1.4s ease-in-out infinite; }
.view-chip.new-green { background: #3f9f5a; color: #fff; border: 2px dashed #1f5e32; }
.view-chip.new-green:hover { filter: brightness(1.06); }
@media (prefers-reduced-motion: reduce) { .log-found.gold { animation: none; } }

/* v1.60: no sideways scrolling on the start screen; the top row wraps on narrow phones. */
.testing-build #menu { overflow-x: hidden; touch-action: pan-y; }
.testing-build .menu-panel { box-sizing: border-box; max-width: 100%; }
.testing-build .difficulty-row { flex-wrap: wrap; justify-content: center; row-gap: 10px; }
@media (max-width: 400px) {
  .testing-build .difficulty-row { gap: 8px; }
  .testing-build .difficulty-row .log-open-btn, .testing-build .difficulty-btn { padding: 8px 12px; }
}

/* v1.60 Easter egg: a sunny start screen (ten taps on the ark). */
/* v1.61: a press (or an idle moment) gives the ark a selected animal's squash and stretch:
   wide and short, then tall and narrow, then a small settle, standing on its keel (0.6 s). */
/* v1.64: on the ark's own drawing only (the water stays still). */
.menu-ark .ark-squash { transform-box: fill-box; transform-origin: 50% 100%; }
.menu-ark .ark-squash.ark-tap { animation: ark-jiggle 0.6s linear; }
@keyframes ark-jiggle {
  0% { transform: scale(1, 1); animation-timing-function: ease-in-out; }
  26.7% { transform: scale(1.2, 0.9); animation-timing-function: ease-in-out; }
  53.3% { transform: scale(0.92, 1.12); animation-timing-function: ease-in-out; }
  80% { transform: scale(1.05, 0.97); animation-timing-function: ease-in-out; }
  100% { transform: scale(1, 1); }
}
/* The idle ripple: the retry ripple's two rings (water-blue, then white just inside it), 0.65 s. */
.testing-build #menu .menu-panel { position: relative; }
.ark-ripple { position: absolute; width: 0; height: 0; pointer-events: none; z-index: 0; }
.menu-ark { position: relative; z-index: 1; }
.ark-ripple i { position: absolute; left: -120px; top: -40px; width: 240px; height: 80px; border-radius: 50%; opacity: 0; transform: scale(0.2); }
.ark-ripple i:first-child { border: 10px solid rgba(143, 211, 224, 0.55); }
.ark-ripple i:last-child { border: 3px solid rgba(255, 255, 255, 0.75); }
.ark-ripple.go i:first-child { animation: ark-ripple 0.65s cubic-bezier(0.25, 0.6, 0.4, 1) both; }
.ark-ripple.go i:last-child { animation: ark-ripple-in 0.65s cubic-bezier(0.25, 0.6, 0.4, 1) both; }
@keyframes ark-ripple { 0% { transform: scale(0.2); opacity: 1; border-width: 14px; } 100% { transform: scale(1.25); opacity: 0; border-width: 2px; } }
@keyframes ark-ripple-in { 0% { transform: scale(0.17); opacity: 1; } 100% { transform: scale(1.07); opacity: 0; } }
#scenery.sunny[data-theme='home'] { background: linear-gradient(180deg, #3d9be0 0%, #6db8ec 45%, #a8daf4 78%, #d2eefa 100%); }
#scenery.sunny[data-theme='home'] .sc-far { opacity: 0.16; filter: invert(1) brightness(1.6); }
#scenery.sunny[data-theme='home'] .sc-rain { display: none; }
#scenery.sunny[data-theme='home'] .sc-near { filter: hue-rotate(14deg) saturate(1.3) brightness(1.8); }
#scenery.sunny[data-theme='home'] .sc-fx::after { filter: hue-rotate(12deg) saturate(1.3) brightness(2.1); }
`;