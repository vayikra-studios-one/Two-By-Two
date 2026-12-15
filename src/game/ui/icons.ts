/**
 * Icons for the wooden buttons (v1.46): the HUD's quick menu and restart, the
 * quick wheel and the start screen's music and sound switches. Simple cream
 * strokes with round ends, drawn to match the game's other line art.
 */
export type IconName = 'burger' | 'close' | 'retry' | 'music' | 'music-off' | 'sound' | 'sound-off' | 'exit';

const SLASH = "<path d='M4.5 4.5 19.5 19.5' stroke='#4e2f16' stroke-width='5'/><path d='M4.5 4.5 19.5 19.5'/>";

const PATHS: Record<IconName, string> = {
  burger: "<path d='M5 7h14M5 12h14M5 17h14'/>",
  close: "<path d='M6.5 6.5l11 11M17.5 6.5l-11 11'/>",
  retry: "<path d='M18.5 12a6.5 6.5 0 1 1-1.9-4.6'/><path d='M17.5 3.8v4.2h-4.2'/>",
  music: "<path d='M9.5 17V5.5l9-2V15'/><circle cx='7' cy='17' r='2.6' fill='currentColor'/><circle cx='16' cy='15' r='2.6' fill='currentColor'/>",
  'music-off': "<path d='M9.5 17V5.5l9-2V15'/><circle cx='7' cy='17' r='2.6' fill='currentColor'/><circle cx='16' cy='15' r='2.6' fill='currentColor'/>" + SLASH,
  sound: "<path d='M4 9.5h3.5L12 5.5v13l-4.5-4H4z' fill='currentColor'/><path d='M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11'/>",
  'sound-off': "<path d='M4 9.5h3.5L12 5.5v13l-4.5-4H4z' fill='currentColor'/><path d='M15.5 9.5l5 5M20.5 9.5l-5 5'/>",
  // "Exit left": an arrow out through a doorway, <-]
  exit: "<path d='M13.5 4.5h5v15h-5'/><path d='M15.5 12H4.5'/><path d='M8.5 8l-4 4 4 4'/>",
};

/** The SVG markup for an icon, sized by CSS (.wood-btn svg). */
export function icon(name: IconName): string {
  return `<svg viewBox='0 0 24 24' aria-hidden='true' fill='none' stroke='currentColor' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'>${PATHS[name]}</svg>`;
}
