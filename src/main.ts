import Phaser from 'phaser';
import './game/ui/styles.css';
import { LEVELS, QUESTIONS } from './data';
import { GameController } from './game/GameController';
import { BoardScene } from './game/scenes/BoardScene';
import { Ui } from './game/ui/Ui';
import { audio } from './game/audio/AudioEngine';
import { levelProgress } from './game/ui/levelProgress';
import { startVayikraBridge } from './vayikraBridge';

const controller = new GameController(LEVELS, { questions: QUESTIONS });
const parent = document.getElementById('game')!;

// Render at device resolution so text and edges stay crisp on high-DPI phones:
// the canvas is dpr× larger and zoomed back down to CSS size.
const dpr = Math.min(window.devicePixelRatio || 1, 3);
const size = () => ({ w: Math.max(1, parent.clientWidth), h: Math.max(1, parent.clientHeight) });

const { w, h } = size();
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent,
  transparent: true,
  width: w * dpr,
  height: h * dpr,
  scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr },
  input: { activePointers: 1 },
  banner: false,
  // Game audio is handled by src/game/audio; Phaser's own sound system isn't used.
  audio: { noAudio: true },
});

game.scene.add('board', BoardScene, true, { controller });

new ResizeObserver(() => {
  const s = size();
  game.scale.resize(s.w * dpr, s.h * dpr);
}).observe(parent);

audio.init();
controller.onAnimalTap = (species) => audio.animal(species);

const ui = new Ui(controller);
ui.showMenu();

// Inside the VAYIKRa app: progress is kept with the player's account and shown on their Profile.
startVayikraBridge({ total: LEVELS.length, completed: () => levelProgress.completed() });

// Playtest/debug hook: open with ?debug to inspect state from the browser console.
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as Record<string, unknown>).__ark = { controller, game, audio, questions: QUESTIONS };
}

// Fonts load asynchronously; redraw board labels once they are ready.
document.fonts?.ready.then(() => game.scale.emit(Phaser.Scale.Events.RESIZE));
