# Two By Two

A Noah's Ark animal-pairing puzzle for desktop and mobile browsers. Phaser 3 + TypeScript + Vite.

```
npm install
npm run dev      # play locally
npm test         # game-rule tests (no browser needed)
npm run build    # validate levels, typecheck, build to dist/
```

Deploy to Vercel by importing the repo (framework preset: Vite).

Rules, architecture and roadmap: see [DESIGN.md](DESIGN.md). Levels live in `src/data/levels/` as ASCII maps; questions in `src/data/questions.json`.

Animal icons are generated from `src/data/species.json` with `python3 scripts/generate_icons.py` (needs Pillow and the Noto Color Emoji font). Icon artwork: [Noto Color Emoji](https://github.com/googlefonts/noto-emoji), SIL Open Font License 1.1.
