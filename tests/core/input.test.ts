import { expect, test } from 'vitest';
import { InputCollector } from '../../src/core/input';
import { BALANCE } from '../../src/core/balance';

const I = BALANCE.input;

test('quick attack tap is light on release', () => {
  const c = new InputCollector();
  c.press('attack', 0);
  expect(c.poll(50).light).toBe(false);
  c.release('attack', 100);
  const i = c.poll(100);
  expect(i.light).toBe(true);
  expect(i.heavy).toBe(false);
  expect(c.poll(110).light).toBe(false);
});

test('held attack becomes heavy at threshold, not light', () => {
  const c = new InputCollector();
  c.press('attack', 0);
  expect(c.poll(I.heavyHoldMs - 10).heavy).toBe(false);
  expect(c.poll(I.heavyHoldMs).heavy).toBe(true);
  expect(c.poll(I.heavyHoldMs + 10).heavy).toBe(false);
  c.release('attack', 400);
  const i = c.poll(400);
  expect(i.light).toBe(false);
  expect(i.heavy).toBe(false);
});

test('roll fires on press with no input delay, holding on sprints', () => {
  const c = new InputCollector();
  c.press('roll', 0);
  expect(c.poll(0).roll).toBe(true);
  c.release('roll', 100);
  expect(c.poll(100).roll).toBe(false);
  c.press('roll', 1000);
  const first = c.poll(1000);
  expect(first.roll).toBe(true);
  expect(first.sprint).toBe(false);
  expect(c.poll(1000 + I.rollTapMaxMs - 10).sprint).toBe(false);
  expect(c.poll(1000 + I.rollTapMaxMs + 10).sprint).toBe(true);
  c.release('roll', 1500);
  const i = c.poll(1500);
  expect(i.roll).toBe(false);
  expect(i.sprint).toBe(false);
});

test('block tap parries, block hold blocks immediately', () => {
  const c = new InputCollector();
  c.press('block', 0);
  expect(c.poll(0).block).toBe(true);
  c.release('block', 80);
  const i = c.poll(80);
  expect(i.parry).toBe(true);
  expect(i.block).toBe(false);
  c.press('block', 500);
  c.release('block', 500 + I.parryTapMaxMs + 50);
  expect(c.poll(500 + I.parryTapMaxMs + 50).parry).toBe(false);
});

test('flask, item, interact fire on press once', () => {
  const c = new InputCollector();
  c.press('flask', 0);
  c.press('item', 0);
  c.press('interact', 0);
  const i = c.poll(0);
  expect([i.flask, i.item, i.interact]).toEqual([true, true, true]);
  const j = c.poll(10);
  expect([j.flask, j.item, j.interact]).toEqual([false, false, false]);
});

test('simultaneous presses produce one intent each', () => {
  const c = new InputCollector();
  c.setMove({ x: 1, y: 0 });
  c.press('attack', 0);
  c.press('roll', 0);
  c.release('attack', 50);
  c.release('roll', 50);
  const i = c.poll(50);
  expect(i.light && i.roll && i.move.x === 1).toBe(true);
  const j = c.poll(60);
  expect(j.light || j.roll).toBe(false);
});

test('deadzone zeroes small move and rescales the rest', () => {
  const c = new InputCollector();
  c.setMove({ x: I.deadzone / 2, y: 0 });
  expect(c.poll(0).move).toEqual({ x: 0, y: 0 });
  c.setMove({ x: 1, y: 0 });
  expect(c.poll(0).move.x).toBeCloseTo(1);
  c.setMove({ x: 3, y: 4 });
  const m = c.poll(0).move;
  expect(Math.hypot(m.x, m.y)).toBeCloseTo(1);
});

test('keyboard sprint held', () => {
  const c = new InputCollector();
  c.setSprintHeld(true);
  expect(c.poll(0).sprint).toBe(true);
  c.setSprintHeld(false);
  expect(c.poll(0).sprint).toBe(false);
});

test('release without press is ignored', () => {
  const c = new InputCollector();
  c.release('attack', 10);
  expect(c.poll(10).light).toBe(false);
});
