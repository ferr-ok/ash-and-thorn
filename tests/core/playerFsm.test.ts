import { expect, test } from 'vitest';
import { PlayerFsm, type PlayerEvent, type PlayerIntent } from '../../src/core/playerFsm';
import { Stamina } from '../../src/core/stamina';
import { BALANCE } from '../../src/core/balance';
import { combinedMods } from '../../src/core/inventory';
import { addItem, equip, startingInventory } from '../../src/core/inventory';
import { incomingDamage } from '../../src/core/combat';

const sword = BALANCE.weapons.sword;
const cloak = BALANCE.armor.cloak;
const P = BALANCE.player;

function noIntent(): PlayerIntent {
  return { move: { x: 0, y: 0 }, light: false, heavy: false, roll: false, sprint: false, block: false, parry: false, flask: false, item: false, interact: false };
}

function mk(talisman?: 'featherStep') {
  let inv = startingInventory();
  if (talisman) inv = equip(addItem(inv, talisman), 'talisman0', talisman);
  const stamina = new Stamina(80);
  const fsm = new PlayerFsm({ maxHp: 100, stamina, weapon: sword, armor: cloak, mods: combinedMods(inv), flasks: 4, flaskHeal: 40 });
  let now = 0;
  const events: PlayerEvent[] = [];
  /** Advance in 10ms ticks; `at(t)` returns intent overrides for the tick at absolute time t. */
  const run = (ms: number, at: (t: number) => Partial<PlayerIntent> = () => ({})) => {
    const end = now + ms;
    while (now < end) {
      now += 10;
      events.push(...fsm.update(10, now, { ...noIntent(), ...at(now) }));
    }
  };
  const press = (i: Partial<PlayerIntent>) => {
    now += 10;
    events.push(...fsm.update(10, now, { ...noIntent(), ...i }));
  };
  return { fsm, stamina, events, run, press, time: () => now };
}

test('light attack goes windup→active→recovery→idle and emits attackActive once', () => {
  const h = mk();
  h.press({ light: true });
  expect(h.fsm.action).toBe('light');
  expect(h.fsm.phase).toBe('windup');
  h.run(sword.light.windupMs);
  expect(h.fsm.phase).toBe('active');
  h.run(sword.light.activeMs);
  expect(h.fsm.phase).toBe('recovery');
  h.run(sword.light.recoveryMs);
  expect(h.fsm.action).toBe('idle');
  expect(h.events.filter((e) => e.type === 'attackActive')).toEqual([{ type: 'attackActive', attack: 'light' }]);
  expect(h.stamina.value).toBeLessThanOrEqual(80 - sword.light.stamina + 1);
});

test('roll pressed during attack windup cancels the swing; attack stamina is not refunded', () => {
  const h = mk();
  h.press({ light: true });
  h.run(40);
  expect(h.fsm.phase).toBe('windup');
  h.press({ roll: true });
  expect(h.fsm.action).toBe('roll');
  expect(h.stamina.value).toBeCloseTo(80 - sword.light.stamina - P.rollStamina, 0);
  h.run(sword.light.windupMs + sword.light.activeMs);
  expect(h.events.some((e) => e.type === 'attackActive')).toBe(false);
});

test('roll pressed during heavy windup cancels it too', () => {
  const h = mk();
  h.press({ heavy: true });
  h.press({ roll: true });
  expect(h.fsm.action).toBe('roll');
});

test('roll during the active phase is buffered, not cancelling', () => {
  const h = mk();
  h.press({ light: true });
  h.run(sword.light.windupMs + 10);
  expect(h.fsm.phase).toBe('active');
  h.press({ roll: true });
  expect(h.fsm.action).toBe('light');
});

test('roll without stamina for it during windup leaves the swing running', () => {
  const h = mk();
  h.press({ light: true });
  h.stamina.drain(h.stamina.value, h.time()); // any positive stamina allows an action, so "not enough" means empty
  h.press({ roll: true });
  expect(h.fsm.action).toBe('light');
  h.run(sword.light.windupMs);
  expect(h.events.some((e) => e.type === 'attackActive')).toBe(true);
});

test('movement during attack is ignored', () => {
  const h = mk();
  h.press({ light: true });
  h.press({ move: { x: 1, y: 0 } });
  expect(h.fsm.velocity).toEqual({ x: 0, y: 0 });
});

test('buffered roll fires once after recovery', () => {
  const h = mk();
  h.press({ light: true });
  const total = sword.light.windupMs + sword.light.activeMs + sword.light.recoveryMs;
  const start = h.time();
  h.run(total, (t) => {
    const left = start + total - t;
    return left === 200 || left === 100 ? { roll: true } : {};
  });
  expect(h.fsm.action).toBe('roll');
  expect(h.stamina.value).toBeCloseTo(80 - sword.light.stamina - P.rollStamina, 0);
  h.run(cloak.rollMs + 50);
  expect(h.fsm.action).toBe('idle');
});

test('roll grants iframes only inside armor window', () => {
  const h = mk();
  h.press({ roll: true });
  h.run(20);
  expect(h.fsm.isInvulnerable()).toBe(false);
  h.run(80);
  expect(h.fsm.isInvulnerable()).toBe(true);
  h.run(300);
  expect(h.fsm.isInvulnerable()).toBe(false);
});

test('featherStep extends iframes by 60ms', () => {
  const h = mk('featherStep');
  h.press({ roll: true });
  h.run(cloak.iframeEndMs + 40);
  expect(h.fsm.isInvulnerable()).toBe(true);
});

test('roll moves in the input direction at rollDistance/rollMs', () => {
  const h = mk();
  h.press({ roll: true, move: { x: 0, y: 1 } });
  expect(h.fsm.velocity.y).toBeCloseTo((cloak.rollDistance / cloak.rollMs) * 1000);
  expect(h.fsm.velocity.x).toBeCloseTo(0);
});

test('cannot attack at 0 stamina, can at 1', () => {
  const h = mk();
  h.stamina.spend(80, h.time());
  h.press({ light: true });
  expect(h.fsm.action).toBe('idle');
  h.stamina.value = 1;
  h.press({ light: true });
  expect(h.fsm.action).toBe('light');
  expect(h.stamina.value).toBe(0);
});

test('walking speed comes from armor', () => {
  const h = mk();
  h.press({ move: { x: 1, y: 0 } });
  expect(h.fsm.action).toBe('move');
  expect(h.fsm.velocity.x).toBeCloseTo(P.walkSpeed * cloak.moveSpeedMult);
});

test('sprint drains stamina and falls back to move at zero', () => {
  const h = mk();
  h.press({ move: { x: 1, y: 0 }, sprint: true });
  expect(h.fsm.action).toBe('sprint');
  h.run(4100, () => ({ move: { x: 1, y: 0 }, sprint: true }));
  expect(h.stamina.value).toBe(0);
  expect(h.fsm.action).toBe('move');
});

test('exhausted sprint stays move until sprint is released', () => {
  const h = mk();
  h.press({ move: { x: 1, y: 0 }, sprint: true });
  h.run(6000, () => ({ move: { x: 1, y: 0 }, sprint: true }));
  expect(h.stamina.value).toBeGreaterThan(0);
  expect(h.fsm.action).toBe('move');
  h.press({ move: { x: 1, y: 0 } });
  h.press({ move: { x: 1, y: 0 }, sprint: true });
  expect(h.fsm.action).toBe('sprint');
});

test('flask heals at end and decrements flasks', () => {
  const h = mk();
  h.fsm.restore(50, 4);
  h.press({ flask: true });
  expect(h.fsm.flasks).toBe(3);
  expect(h.fsm.hp).toBe(50);
  h.run(BALANCE.flask.drinkMs);
  expect(h.fsm.hp).toBe(90);
  expect(h.events).toContainEqual({ type: 'healed', amount: 40 });
  expect(h.fsm.action).toBe('idle');
});

test('flask with none left does nothing', () => {
  const h = mk();
  h.fsm.restore(50, 0);
  h.press({ flask: true });
  expect(h.fsm.action).toBe('idle');
});

test('hit while drinking cancels heal but spends flask', () => {
  const h = mk();
  h.fsm.restore(50, 4);
  h.press({ flask: true });
  h.run(400);
  h.fsm.receiveHit({ damage: 10, poise: 5, from: { x: 30, y: 0 }, parryable: true }, h.time());
  h.run(2000);
  expect(h.fsm.flasks).toBe(3);
  expect(h.fsm.hp).toBe(50 - incomingDamage(10, cloak.defense));
  expect(h.events.some((e) => e.type === 'healed')).toBe(false);
});

test('parry window negates parryable hit', () => {
  const h = mk();
  h.press({ parry: true });
  h.run(50);
  expect(h.fsm.receiveHit({ damage: 30, poise: 10, from: { x: 50, y: 0 }, parryable: true }, h.time())).toBe('parried');
  expect(h.fsm.hp).toBe(100);
});

test('parry does not work on unparryable hits or after the window', () => {
  const h = mk();
  h.press({ parry: true });
  expect(h.fsm.receiveHit({ damage: 10, poise: 0, from: { x: 50, y: 0 }, parryable: false }, h.time())).toBe('hurt');
  const g = mk();
  g.press({ parry: true });
  g.run(P.parryWindowMs + 20);
  expect(g.fsm.receiveHit({ damage: 10, poise: 0, from: { x: 50, y: 0 }, parryable: true }, g.time())).toBe('hurt');
});

test('block from the front absorbs, from behind does not', () => {
  const h = mk();
  h.press({ move: { x: 1, y: 0 } }); // face +x
  h.press({ block: true });
  expect(h.fsm.action).toBe('block');
  expect(h.fsm.receiveHit({ damage: 50, poise: 10, from: { x: 50, y: 0 }, parryable: true }, h.time())).toBe('blocked');
  expect(h.fsm.hp).toBe(100 - incomingDamage(10, cloak.defense));
  const hp = h.fsm.hp;
  expect(h.fsm.receiveHit({ damage: 50, poise: 10, from: { x: -50, y: 0 }, parryable: true }, h.time())).toBe('hurt');
  expect(h.fsm.hp).toBe(hp - incomingDamage(50, cloak.defense));
});

test('guard break staggers', () => {
  const h = mk();
  h.press({ block: true });
  h.stamina.value = 5;
  expect(h.fsm.receiveHit({ damage: 50, poise: 10, from: { x: 50, y: 0 }, parryable: true }, h.time())).toBe('guardBroken');
  h.press({ block: true });
  expect(h.fsm.action).toBe('stagger');
  h.run(P.guardBreakMs + 20, () => ({ block: true }));
  expect(h.fsm.action).toBe('block');
});

test('being hit staggers and clears the buffer', () => {
  const h = mk();
  h.press({ light: true });
  h.fsm.receiveHit({ damage: 10, poise: 5, from: { x: 30, y: 0 }, parryable: true }, h.time());
  expect(h.fsm.action).toBe('stagger');
  h.run(P.staggerMs + 20);
  expect(h.fsm.action).toBe('idle');
});

test('heavy attack in active phase is not interrupted', () => {
  const h = mk();
  h.press({ heavy: true });
  h.run(sword.heavy.windupMs + 10);
  expect(h.fsm.phase).toBe('active');
  h.fsm.receiveHit({ damage: 10, poise: 5, from: { x: 30, y: 0 }, parryable: true }, h.time());
  expect(h.fsm.action).toBe('heavy');
});

test('rolling through a hit ignores it', () => {
  const h = mk();
  h.press({ roll: true });
  h.run(100);
  expect(h.fsm.receiveHit({ damage: 99, poise: 50, from: { x: 30, y: 0 }, parryable: true }, h.time())).toBe('ignored');
  expect(h.fsm.hp).toBe(100);
});

test('death emits died once', () => {
  const h = mk();
  expect(h.fsm.receiveHit({ damage: 1000, poise: 0, from: { x: 30, y: 0 }, parryable: false }, h.time())).toBe('killed');
  h.run(100, () => ({ light: true }));
  expect(h.events.filter((e) => e.type === 'died')).toHaveLength(1);
  expect(h.fsm.action).toBe('dead');
  expect(h.fsm.receiveHit({ damage: 10, poise: 0, from: { x: 30, y: 0 }, parryable: false }, h.time())).toBe('ignored');
});

test('restore sets idle with given hp and flasks', () => {
  const h = mk();
  h.press({ light: true });
  h.fsm.restore(30, 2);
  expect(h.fsm.action).toBe('idle');
  expect(h.fsm.phase).toBeNull();
  expect(h.fsm.hp).toBe(30);
  expect(h.fsm.flasks).toBe(2);
});

test('interact fires only when free', () => {
  const h = mk();
  h.press({ interact: true });
  expect(h.events).toContainEqual({ type: 'interact' });
});

test('item use emits useItem and commits for itemUseMs', () => {
  const h = mk();
  h.press({ item: true });
  expect(h.fsm.action).toBe('item');
  expect(h.events).toContainEqual({ type: 'useItem' });
  h.run(P.itemUseMs + 10);
  expect(h.fsm.action).toBe('idle');
});

test('persistable state mid-drink keeps the flask unspent', () => {
  const h = mk();
  h.fsm.hp = 50;
  h.press({ flask: true });
  h.run(400);
  expect(h.fsm.persistable()).toEqual({ hp: 50, flasks: 4 });
  h.run(BALANCE.flask.drinkMs);
  expect(h.fsm.persistable()).toEqual({ hp: 90, flasks: 3 });
});

test('persistable state after a hit cancels the drink keeps the flask spent', () => {
  const h = mk();
  h.press({ flask: true });
  h.fsm.receiveHit({ damage: 10, poise: 50, from: { x: 1, y: 0 }, parryable: false }, h.time());
  expect(h.fsm.persistable().flasks).toBe(3);
});
