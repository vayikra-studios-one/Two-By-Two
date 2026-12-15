import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths so the same build works on Vercel and inside a
  // Capacitor/Cordova wrapper later.
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000, // Phaser alone is ~1.2 MB
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // The persistent module cache can keep a stale import.meta.glob result, so a
    // newly added level JSON would be missed by tests and by `npm run build`.
    fsModuleCache: false,
  },
});
