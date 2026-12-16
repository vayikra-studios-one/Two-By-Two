/**
 * Words that fit the device (v1.56; both builds since v1.65). On a touch screen the
 * game says "Tap" and leaves out "press Space" (there's no keyboard); with a
 * mouse it says "Click".
 */
const touchQuery = (): MediaQueryList | null => (typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null);

/** True on phones and tablets (a finger is the main pointer). */
export const isTouchDevice = (): boolean => touchQuery()?.matches ?? false;

/** "Tap" on touch screens, "Click" with a mouse. */
export const tapWord = (): string => (isTouchDevice() ? 'Tap' : 'Click');

/** Rewrites the question card's instructions now, and again if the main pointer changes. */
export function applyDeviceWording(): void {
  const write = () => {
    const touch = isTouchDevice();
    const cont = document.getElementById('question-continue');
    const next = document.getElementById('question-next');
    if (cont) cont.innerHTML = touch ? 'Tap anywhere to continue.' : 'Click anywhere or press <kbd>Space</kbd> to continue.';
    if (next)
      next.innerHTML = touch
        ? 'Tap this card for a new question.'
        : 'Click this card or press <kbd>Space</kbd> for a new question.';
    // v1.57: "…outside the card to go back to your animals" gave way to the card's ✕;
    // a tap or click outside the card still closes it.
  };
  write();
  touchQuery()?.addEventListener?.('change', write);
}
