/**
 * Which build this is (v1.34).
 *
 * - live:    `npm run build` (or build:live). What players get: no testing tools,
 *            and a one-time fresh start on first opening (see vite.config.ts).
 * - testing: `npm run build:testing`. Everything, including the Testing tools,
 *            ?debug and ?audiocheck, with a "TESTING" tag in the corner.
 *
 * `npm run dev` and the tests count as testing.
 */
declare const __BUILD__: 'live' | 'testing';
export const BUILD = __BUILD__;
export const TESTING = BUILD === 'testing';
