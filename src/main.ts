import Phaser from 'phaser';
import '@fontsource/anton/400.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/800.css';
import { H } from './config';
import { BootScene } from './scenes/boot';
import { TitleScene } from './scenes/title';
import { GameScene } from './scenes/game';

// Width follows the phone's landscape aspect so the court fills the screen
// instead of letterboxing. Court logic is centred on W/2.
function pickWidth() {
  const a = Math.max(innerWidth, innerHeight) / Math.min(innerWidth, innerHeight);
  return Math.round(Math.min(1640, Math.max(1200, H * a)));
}

async function start() {
  try {
    await Promise.all([
      document.fonts.load('40px Anton'),
      document.fonts.load('800 20px "Barlow Condensed"'),
      document.fonts.load('600 20px "Barlow Condensed"'),
    ]);
  } catch { /* fall back to system fonts */ }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#07080d',
    width: pickWidth(),
    height: H,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 4 },
    render: { antialias: true, powerPreference: 'high-performance' },
    fps: { target: 60 },
    scene: [BootScene, TitleScene, GameScene],
  });
  (window as any).__overhead = game; // handy for automated play-tests
}

start();
