import { defineConfig } from 'vitest/config';

/**
 * Two builds (v1.34):
 *   vite build --mode live     → dist-live/     (npm run build, build:live; what Vercel serves)
 *   vite build --mode testing  → dist-testing/  (npm run build:testing)
 * Dev and tests count as testing. See src/env.ts.
 */
export default defineConfig(({ mode }) => {
  const build = mode === 'live' || mode === 'production' ? 'live' : 'testing';
  return {
    // Relative asset paths so the same build works on Vercel, on GitHub Pages
    // (vayikra-studios-one.github.io/Two-By-Two/, v1.55; './' finds the files there
    // just as '/Two-By-Two/' would) and inside a Capacitor/Cordova wrapper later.
    base: './',
    define: { __BUILD__: JSON.stringify(build) },
    build: {
      target: 'es2020',
      outDir: `dist-${build}`,
      chunkSizeWarningLimit: 2000, // Phaser alone is ~1.2 MB
    },
    plugins: [
      {
        name: 'two-by-two-build',
        transformIndexHtml(html: string) {
          html = html.replace('%APP_TITLE%', build === 'live' ? 'Two By Two' : 'Two By Two (Testing)');
          if (build !== 'live') return html;
          // v1.54: the live build leaves the testing tools out of the page entirely.
          html = html.replace(/<!--testing:start-->[\s\S]*?<!--testing:end-->/g, '');
          // The live build starts everyone fresh once (v1.34): progress saved by
          // earlier test versions at the same address is cleared on first opening.
          // The marker sits outside the "two-by-two" keys so save codes never touch it.
          const fresh = `<script>try{if(localStorage.getItem('twobytwo-live-start')!=='1'){Object.keys(localStorage).filter(function(k){return k.indexOf('two-by-two')===0}).forEach(function(k){localStorage.removeItem(k)});localStorage.setItem('twobytwo-live-start','1')}}catch(e){}</script>`;
          return html.replace('</head>', `    ${fresh}\n  </head>`);
        },
      },
    ],
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
      // The persistent module cache can keep a stale import.meta.glob result, so a
      // newly added level JSON would be missed by tests and by `npm run build`.
      fsModuleCache: false,
    },
  };
});
