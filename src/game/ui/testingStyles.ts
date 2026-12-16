/**
 * Styles only the testing build uses (v1.54): the "TESTING" tag and the Testing
 * tools' card. (The v1.56–v1.64 testing styles moved to extras.css for both builds in v1.65.) Added by main.ts inside `if (TESTING)`, so the live build has none of it.
 */
export const TESTING_CSS = `
.testing-build #menu .menu-tools { background: #fbf3e2; border-radius: 14px; padding: 10px 12px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2); }
.build-tag { position: fixed; right: 8px; bottom: 8px; z-index: 9000; padding: 3px 8px; border-radius: 999px; background: #c0392b; color: #fff; font: 700 11px/1.4 system-ui, sans-serif; letter-spacing: 1.2px; pointer-events: none; opacity: 0.85; }
/* v1.38: the Testing box keeps a card of its own on the see-through panel. */
/* v1.65: the keyboard legend keeps clear of the TESTING tag. */
.testing-build #keys.key-legend { bottom: calc(36px + env(safe-area-inset-bottom, 0px)); }
`;
