import { renderLoop, LOOP_SECONDS } from '../../src/game/audio/music';
(window as unknown as Record<string, unknown>).M = { renderLoop, LOOP_SECONDS };
