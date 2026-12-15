import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
export default {
  root: here,
  logLevel: 'warn',
  build: { outDir: here + 'out', emptyOutDir: true, lib: { entry: here + 'entry.ts', formats: ['iife'], name: 'MUSIC', fileName: () => 'music.js' } },
};
