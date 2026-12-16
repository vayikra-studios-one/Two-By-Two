import Phaser from 'phaser';
import './game/ui/styles.css';
import { migrate, requestPersistentStorage } from './game/ui/saveGame';
import './game/ui/scenery.css';
import './game/ui/extras.css';
import { LEVELS, QUESTIONS } from './data';
import { GameController } from './game/GameController';
import { BoardScene } from './game/scenes/BoardScene';
import { Ui } from './game/ui/Ui';
import { mountAudioCheck } from './game/ui/audioCheck';
import { TESTING_CSS } from './game/ui/testingStyles';
import { applyDeviceWording } from './game/ui/deviceWords';
import { mountSunnyEgg, raiseArkWater } from './game/ui/uiExtras';
import { TESTING } from './env';
import { audio } from './game/audio/AudioEngine';
import { completedLevels } from './game/ui/levelProgress';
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

migrate(); // convert older saves before anything reads them (v1.19); never clears them
requestPersistentStorage(); // ask the browser not to clear saved progress
audio.init();
controller.onAnimalTap = (species) => audio.animal(species);

const ui = new Ui(controller);
ui.showMenu();

// The VAYIKRa app (v1.55): inside the app, progress is kept with the player's account
// and the app's game record shows the levels won. On its own the game is unchanged.
// Started after the save system has loaded, so start-up housekeeping (such as
// migrate) never looks like newer progress than the account's.
startVayikraBridge({ prefix: 'two-by-two:', total: LEVELS.length, completed: completedLevels });

// Tried in the testing build in v1.56–v1.64, in both builds since v1.65.
applyDeviceWording(); // "Tap" on touch screens, "Click" with a mouse
raiseArkWater(); // the start screen's ark sits in its waves
mountSunnyEgg(); // ten taps on the ark bring out the sun

// Testing tools (v1.34). Everything here sits inside `if (TESTING)`, a constant
// the build fills in, so the live build drops it all (v1.54): the tag, its styles,
// the audio check panel and the ?debug hook. The Testing buttons themselves are
// left out of the live page (vite.config.ts).
if (TESTING) {
  const style = document.createElement('style');
  style.textContent = TESTING_CSS;
  document.head.append(style);
  document.body.classList.add('testing-build'); // v1.37: e.g. the Testing tools' card
  const tag = document.createElement('div');
  tag.className = 'build-tag';
  tag.textContent = 'TESTING';
  tag.setAttribute('aria-hidden', 'true');
  document.body.append(tag);

  // Audio check panel (v1.32): the Testing button on the start screen, or ?audiocheck.
  let audioCheck = false;
  const openAudioCheck = () => {
    if (audioCheck) return;
    audioCheck = true;
    mountAudioCheck(() => (audioCheck = false));
  };
  document.getElementById('btn-audio-check')?.addEventListener('click', openAudioCheck);
  if (new URLSearchParams(location.search).has('audiocheck')) openAudioCheck();

  // Playtest/debug hook: open with ?debug to inspect state from the browser console.
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).__ark = { controller, game, audio, questions: QUESTIONS };
  }
}

// Fonts load asynchronously; redraw board labels once they are ready.
// The event carries the sizes Phaser's own resize sends: its cameras read them,
// and without them a page in a frame (the VAYIKRa app) logged an error (v1.55).
document.fonts?.ready.then(() => {
  const sc = game.scale;
  sc.emit(Phaser.Scale.Events.RESIZE, sc.gameSize, sc.baseSize, sc.displaySize, sc.width, sc.height);
});
