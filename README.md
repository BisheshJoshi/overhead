# Overhead

A side-view 2v2 volleyball game for phones, held landscape. Charge a spike, time the jump, and smash it.

Built with Phaser 3 + Vite + TypeScript. Deploys to Vercel as a static site.

## Play

- **Movement is automatic**: Ren runs to the ball when it's his. Drag on the left half (the stick) to take over.
- **BUMP**: tap as the ball reaches you. The button pulses when a dig is coming.
- **SPIKE**: hold to charge (ring around the button), release to jump. The hit happens when your hand meets the ball.
- **Serve**: hold SPIKE and release while the meter is in the white band for a perfect jump serve. BUMP gives a safe float serve.
- Desktop: arrows or WASD to move, J to bump, Space or K to spike, Esc to pause

Hit at the top of your jump with a full charge for an **ELITE** spike.

## Run locally

```bash
npm install
npm run dev        # open the printed URL on your phone (same Wi-Fi)
npm run build      # production build in dist/
npm run build:single  # one self-contained HTML file in dist-single/
```

## Android app

The same game is wrapped as an Android app with [Capacitor](https://capacitorjs.com/): landscape locked, fullscreen, screen kept awake, vibration on big hits.

- Every push to `main` builds a debug APK on GitHub Actions (**Actions** tab, then **Android APK**, then the `overhead-debug-apk` artifact).
- Download it on your phone, unzip, and open `app-debug.apk` (allow installs from your browser or files app when asked).
- Local build (needs Node 24, JDK 21 and Android Studio): `npm run build && npx cap sync android && npx cap open android`.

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
