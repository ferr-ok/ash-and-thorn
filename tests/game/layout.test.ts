import { expect, test } from 'vitest';
import { computeLayout } from '../../src/game/layout';

function inside(L: ReturnType<typeof computeLayout>) {
  for (const b of L.buttons) {
    expect(b.x - b.r, b.id).toBeGreaterThanOrEqual(0);
    expect(b.y - b.r, b.id).toBeGreaterThanOrEqual(0);
    expect(b.x + b.r, b.id).toBeLessThanOrEqual(L.width);
    expect(b.y + b.r, b.id).toBeLessThanOrEqual(L.height);
  }
}

test('portrait phone: buttons inside screen and outside the joystick zone', () => {
  const L = computeLayout(390, 844, true);
  inside(L);
  for (const b of L.buttons.filter((b) => b.id !== 'menu' && b.id !== 'bag')) {
    expect(b.x - b.r, b.id).toBeGreaterThan(L.joystickZone.x + L.joystickZone.w);
  }
});

test('small portrait phone still fits', () => {
  inside(computeLayout(320, 568, true));
});

test('landscape phone fits', () => {
  inside(computeLayout(844, 390, true));
});

test('buttons do not overlap each other', () => {
  for (const [w, h] of [[390, 844], [320, 568], [844, 390], [1024, 768]]) {
    const L = computeLayout(w, h, true);
    for (let i = 0; i < L.buttons.length; i++)
      for (let j = i + 1; j < L.buttons.length; j++) {
        const a = L.buttons[i];
        const b = L.buttons[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${w}x${h} ${a.id}/${b.id}`).toBeGreaterThanOrEqual(a.r + b.r);
      }
  }
});

test('safe area pushes buttons in', () => {
  const a = computeLayout(390, 844, true);
  const b = computeLayout(390, 844, true, { top: 0, bottom: 34, left: 0, right: 0 });
  const atkA = a.buttons.find((x) => x.id === 'attack')!;
  const atkB = b.buttons.find((x) => x.id === 'attack')!;
  expect(atkB.y).toBeCloseTo(atkA.y - 34);
});

test('landscape desktop without touch has only the corner buttons', () => {
  expect(computeLayout(1280, 720, false).buttons.map((b) => b.id).sort()).toEqual(['bag', 'map', 'menu']);
});

test('the map button sits left of the bag, same size and row', () => {
  const L = computeLayout(390, 844, true);
  const bag = L.buttons.find((b) => b.id === 'bag')!;
  const map = L.buttons.find((b) => b.id === 'map')!;
  expect(map.y).toBe(bag.y);
  expect(map.r).toBe(bag.r);
  const menu = L.buttons.find((b) => b.id === 'menu')!;
  expect(map.x).toBeCloseTo(bag.x - (menu.x - bag.x));
});

test('zoom shows about 7.5 tiles on short side', () => {
  const L = computeLayout(390, 844, true);
  expect(390 / (64 * L.zoom)).toBeCloseTo(7.5, 1);
  const D = computeLayout(1280, 720, false);
  expect(720 / (64 * D.zoom)).toBeCloseTo(7.5, 1);
});
