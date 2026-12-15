import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ctx, picture } from '../../core/__tests__/helpers';
import { GameController } from '../GameController';

beforeAll(() => {
  // The controller's patrol clock uses window timers; Node has the same functions.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
});

let c: GameController;
const load = (map: string[]) => {
  c = new GameController([picture(map)], ctx);
  c.startLevel(0);
  return c;
};
afterEach(() => c?.stop());
const pos = (id: string) => c.state.pieces[id]?.pos;

describe('touch controls (v1.12)', () => {
  it('a tap selects an animal, a second tap lets it go; taps never move it', () => {
    load(['l....', '....B', 'l....']);
    c.touchTap({ x: 0, y: 0 });
    expect(c.selected).toBe('p-l1');
    c.touchTap({ x: 1, y: 0 }); // next to it: no longer a move on touch screens
    expect(pos('p-l1')).toEqual({ x: 0, y: 0 });
    expect(c.selected).toBe('p-l1');
    c.touchTap({ x: 0, y: 2 }); // another animal
    expect(c.selected).toBe('p-l2');
    c.touchTap({ x: 0, y: 2 });
    expect(c.selected).toBeNull();
  });

  it('a swipe anywhere moves the selected animal one square that way', () => {
    load(['l....', '....B', 'l....']);
    c.touchTap({ x: 0, y: 0 });
    c.swipe('right', { x: 4, y: 2 }); // starting far from the animal
    expect(pos('p-l1')).toEqual({ x: 1, y: 0 });
    c.swipe('down', { x: 0, y: 0 });
    expect(pos('p-l1')).toEqual({ x: 1, y: 1 });
  });

  it('with nothing selected, a swipe starting on an animal picks it up and moves it', () => {
    load(['l....', '....B', 'l....']);
    c.swipe('right', { x: 3, y: 0 }); // empty square: nothing happens
    expect(c.selected).toBeNull();
    c.swipe('right', { x: 0, y: 2 });
    expect(c.selected).toBe('p-l2');
    expect(pos('p-l2')).toEqual({ x: 1, y: 2 });
  });

  it('in a thorn bush, tapping anywhere (even the animal) struggles it free', () => {
    load(['lT..B', 'l....']);
    c.touchTap({ x: 0, y: 0 });
    c.swipe('right', { x: 0, y: 0 });
    expect(c.state.pieces['p-l1']!.trapped).toBe(4);
    c.touchTap({ x: 4, y: 1 });
    c.touchTap({ x: 1, y: 0 });
    c.touchTap({ x: 3, y: 0 });
    expect(c.state.pieces['p-l1']!.trapped).toBe(1);
    c.touchTap({ x: 2, y: 1 });
    expect(c.state.pieces['p-l1']!.trapped).toBeUndefined();
    expect(pos('p-l1')).toEqual({ x: 1, y: 0 }); // freed, not moved
    expect(c.selected).toBe('p-l1');
    c.touchTap({ x: 0, y: 1 }); // tapping another animal still selects it
    expect(c.selected).toBe('p-l2');
  });
});
