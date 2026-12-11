# Overhead

A side-view 2v2 volleyball game for phones, held landscape. Charge a spike, time the jump, and smash it.

Built with Phaser 3 + Vite + TypeScript. Deploys to Vercel as a static site.

## Play

- **Left thumb**: drag anywhere on the left half to move (left/right, and up/down across the court)
- **Right thumb**: tap to bump; hold to charge, release to jump and spike
- **Serve**: hold to toss and charge, release to jump serve. A quick tap gives a float serve.
- Desktop: arrows or WASD to move, Space or J for the action button, Esc to pause

Hit at the top of your jump with a full charge for an **ELITE** spike.

## Run locally

```bash
npm install
npm run dev        # open the printed URL on your phone (same Wi-Fi)
npm run build      # production build in dist/
npm run build:single  # one self-contained HTML file in dist-single/
```

## Deploy to Vercel

Import the repo in Vercel. `vercel.json` already sets the build command (`npm run build`) and output (`dist`).

## Project layout

```
src/
  main.ts            game boot, picks a width that matches the phone's aspect
  config.ts          court size, physics constants, characters, depth helpers
  court.ts           the three courts (arena, rooftop, beach) and the net, baked to textures
  sprites.ts         on-court pose sprites and their squash/stretch animation
  figure.ts          code-drawn fallback figure (used if a sprite is missing)
  fx.ts              impacts, speed readouts, banners, anime cut-ins
  sfx.ts             synthesized sound effects (WebAudio)
  voice.ts           voice lines (ElevenLabs clips in src/assets/voice)
  scenes/
    boot.ts          loads portraits, sprites
    title.ts         title screen and court picker
    game.ts          rally rules, physics, AI, input, HUD
  assets/
    *.webp           cut-in portraits (transparent)
    sprites/         pose sprites: <char>_<pose>.webp + meta.json (foot origins)
    voice/           <who>_<line>.mp3
```

## Adding or replacing art

- **Portraits**: replace `src/assets/<id>.webp` (ace, setter, rival, wall). Transparent background, roughly 820px tall.
- **Pose sprites**: 8 poses per character in this order: idle, run, charge, jump, spike, bump, set, cheer.
  Each is `src/assets/sprites/<id>_<pose>.webp`, facing right, with an entry in `meta.json`.
- **Voice lines**: drop `<prefix>_<line>.mp3` into `src/assets/voice/`. Missing lines are skipped.
  Prefixes: `ren`, `yuki`, `kaede`, `doma`, `ann` (announcer).
