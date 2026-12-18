import { expect, test } from 'vitest';
import { EnemyBrain, PATROL_SPEED_MULT, type EnemyCommand } from '../../src/core/enemyBrain';
import { ENEMIES, type EnemyKind } from '../../src/core/enemies';
import type { Vec2 } from '../../src/core/types';

const home = { x: 0, y: 0 };

function mk(kind: EnemyKind, rng: () => number = () => 0) {
  const b = new EnemyBrain(ENEMIES[kind], home, rng);
  const cmds: EnemyCommand[] = [];
  const run = (ms: number, self: Vec2, player: Vec2 | null) => {
    for (let t = 0; t < ms; t += 10) cmds.push(b.update(10, self, player));
    return cmds[cmds.length - 1];
  };
  return { b, cmds, run };
}

test('idle until player within aggro radius', () => {
  const h = mk('shambler');
  const c = h.run(100, home, { x: ENEMIES.shambler.aggroRadius + 50, y: 0 });
  expect(h.b.state).toBe('idle');
  expect(c.move).toEqual({ x: 0, y: 0 });
  h.run(20, home, { x: 150, y: 0 });
  expect(h.b.state).toBe('chase');
  expect(h.cmds[h.cmds.length - 1].move.x).toBeGreaterThan(0);
});

test('chases then winds up when in range, telegraph true during windup', () => {
  const h = mk('shambler');
  const c = h.run(30, home, { x: 60, y: 0 });
  expect(h.b.state).toBe('windup');
  expect(c.telegraph).toBe(true);
  expect(c.move).toEqual({ x: 0, y: 0 });
});

test('strike emitted exactly once at active start', () => {
  const h = mk('shambler');
  h.run(30, home, { x: 60, y: 0 });
  const atk = h.b.currentAttack!;
  h.run(atk.windupMs + atk.activeMs + 50, home, { x: 60, y: 0 });
  const strikes = h.cmds.filter((c) => c.strike);
  expect(strikes).toHaveLength(1);
  expect(strikes[0].strike!.id).toBe(atk.id);
  expect(strikes[0].telegraph).toBe(false);
});

test('facing locks during active', () => {
  const h = mk('shambler');
  h.run(30, home, { x: 60, y: 0 });
  const atk = h.b.currentAttack!;
  h.run(atk.windupMs, home, { x: 60, y: 0 });
  expect(h.b.state).toBe('active');
  const c = h.run(30, home, { x: 0, y: 60 });
  expect(c.facing).toBeCloseTo(0);
});

test('poise break staggers', () => {
  const h = mk('shambler');
  expect(h.b.takeDamage(1, ENEMIES.shambler.poise + 1)).toBe('staggered');
  expect(h.b.state).toBe('stagger');
  expect(h.b.takeDamage(1, 1)).toBe('hurt');
});

test('parry staggers 1500ms', () => {
  const h = mk('shambler');
  h.run(30, home, { x: 60, y: 0 });
  h.b.parried();
  expect(h.b.state).toBe('stagger');
  expect(h.b.currentAttack).toBeNull();
  h.run(1400, home, { x: 60, y: 0 });
  expect(h.b.state).toBe('stagger');
  h.run(200, home, { x: 200, y: 0 });
  expect(h.b.state).not.toBe('stagger');
});

test('leash: returns home and heals', () => {
  const h = mk('shambler');
  h.run(20, home, { x: 150, y: 0 });
  h.b.takeDamage(40, 0);
  const far = { x: ENEMIES.shambler.leashRadius + 10, y: 0 };
  const c = h.run(20, far, { x: far.x + 30, y: 0 });
  expect(h.b.state).toBe('return');
  expect(c.move.x).toBeLessThan(0);
  h.run(20, { x: 2, y: 0 }, { x: far.x + 30, y: 0 });
  expect(h.b.state).toBe('idle');
  expect(h.b.hp).toBe(ENEMIES.shambler.hp);
});

test('player gone (dead) sends enemy home', () => {
  const h = mk('shambler');
  h.run(20, home, { x: 150, y: 0 });
  h.run(20, { x: 100, y: 0 }, null);
  expect(h.b.state).toBe('return');
});

test('hit while idle aggroes', () => {
  const h = mk('shambler');
  h.b.takeDamage(5, 0);
  expect(h.b.state).toBe('chase');
});

test('death', () => {
  const h = mk('hound');
  expect(h.b.takeDamage(999, 0)).toBe('died');
  expect(h.b.state).toBe('dead');
  const c = h.run(20, home, { x: 30, y: 0 });
  expect(c.move).toEqual({ x: 0, y: 0 });
  expect(c.strike).toBeNull();
});

test('boss enters phase 2 once at 50% and gains phase-2 attacks', () => {
  const def = ENEMIES.thornMatron;
  const h = mk('thornMatron');
  h.run(20, home, { x: 100, y: 0 });
  h.b.takeDamage(def.hp * 0.5, 0);
  expect(h.b.phase).toBe(2);
  expect(h.b.roaring).toBe(true);
  h.run(def.boss!.roarMs + 20, home, { x: 600, y: 0 });
  expect(h.b.roaring).toBe(false);
  h.b.takeDamage(10, 0);
  expect(h.b.roaring).toBe(false);
  expect(h.b.phase).toBe(2);
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const r = mk('thornMatron', () => (i % 10) / 10);
    r.b.takeDamage(def.hp * 0.6, 0);
    r.run(def.boss!.roarMs + 30, home, { x: 60, y: 0 });
    if (r.b.currentAttack) seen.add(r.b.currentAttack.id);
  }
  expect([...seen].some((id) => def.attacks.find((a) => a.id === id)?.phase === 2)).toBe(true);
});

test('phase-2 speed multiplier applies', () => {
  const def = ENEMIES.thornMatron;
  const h = mk('thornMatron');
  h.run(20, home, { x: 390, y: 0 });
  h.b.takeDamage(def.hp * 0.6, 0);
  const c = h.run(def.boss!.roarMs + 20, home, { x: 390, y: 0 });
  expect(c.speedMult).toBeCloseTo(def.boss!.phase2SpeedMult);
});

test('phase-1 brain never picks a phase-2 attack', () => {
  const def = ENEMIES.thornMatron;
  for (let i = 0; i < 50; i++) {
    const h = mk('thornMatron', () => (i * 0.37) % 1);
    h.run(30, home, { x: 60 + (i % 5) * 60, y: 0 });
    if (h.b.currentAttack) expect(h.b.currentAttack.phase).not.toBe(2);
  }
  expect(def.attacks.some((a) => a.phase === 2)).toBe(true);
});

test('attack choice respects range', () => {
  const far = mk('hound');
  far.run(30, home, { x: 120, y: 0 });
  expect(far.b.currentAttack?.id).toBe('lungeBite');
  const near = mk('hound');
  near.run(30, home, { x: 30, y: 0 });
  expect(near.b.currentAttack?.id).toBe('bite1');
});

test('combo follow-up starts right after recovery', () => {
  const h = mk('hound');
  h.run(30, home, { x: 30, y: 0 });
  const a = h.b.currentAttack!;
  expect(a.followUp).toBe('bite2');
  h.run(a.windupMs + a.activeMs + a.recoveryMs + 10, home, { x: 30, y: 0 });
  expect(h.b.currentAttack?.id).toBe('bite2');
});

test('lantern keeper backs away when the player is close', () => {
  const h = mk('lanternKeeper');
  h.run(20, home, { x: 100, y: 0 });
  const c = h.cmds.find((c) => c.move.x !== 0);
  expect(c && c.move.x).toBeLessThan(0);
});

test('reset restores full hp and phase 1', () => {
  const h = mk('thornMatron');
  h.b.takeDamage(ENEMIES.thornMatron.hp * 0.6, 0);
  h.b.reset();
  expect(h.b.hp).toBe(ENEMIES.thornMatron.hp);
  expect(h.b.phase).toBe(1);
  expect(h.b.state).toBe('idle');
  h.b.reset(30);
  expect(h.b.hp).toBe(30);
});

test('all enemy defs: windup ≥ 400ms (readable telegraph)', () => {
  for (const d of Object.values(ENEMIES)) for (const a of d.attacks) expect(a.windupMs).toBeGreaterThanOrEqual(400);
});

test('follow-up ids exist', () => {
  for (const d of Object.values(ENEMIES))
    for (const a of d.attacks) if (a.followUp) expect(d.attacks.some((x) => x.id === a.followUp)).toBe(true);
});

/** Walks a brain by its own commands (speed * speedMult) so position follows the route. */
function walk(b: EnemyBrain, self: Vec2, player: Vec2 | null, ms: number): Vec2 {
  const p = { ...self };
  for (let t = 0; t < ms; t += 10) {
    const c = b.update(10, p, player);
    p.x += c.move.x * b.def.speed * c.speedMult * 0.01;
    p.y += c.move.y * b.def.speed * c.speedMult * 0.01;
  }
  return p;
}

test('idle patrol walks toward the next waypoint at half speed and loops', () => {
  const route = [{ x: 0, y: 0 }, { x: 300, y: 0 }];
  const b = new EnemyBrain(ENEMIES.shambler, route[0], () => 0, route);
  const c = b.update(10, route[0], null);
  expect(PATROL_SPEED_MULT).toBe(0.5);
  expect(c.speedMult).toBe(0.5);
  expect(c.move.x).toBeGreaterThan(0);
  expect(b.anchor()).toEqual(route[1]);
  let p = walk(b, route[0], null, 12000);
  expect(b.state).toBe('idle');
  // after reaching wp1 it heads back toward wp0
  p = walk(b, { x: 300, y: 0 }, null, 100);
  expect(b.anchor()).toEqual(route[0]);
  expect(p.x).toBeLessThan(300);
});

test('patrol that loses the hero resumes from its current waypoint', () => {
  const route = [{ x: 0, y: 0 }, { x: 300, y: 0 }];
  const b = new EnemyBrain(ENEMIES.shambler, route[0], () => 0, route);
  b.update(10, { x: 100, y: 0 }, { x: 150, y: 150 });
  expect(b.state).toBe('chase');
  b.update(10, { x: 100, y: 0 }, null);
  expect(b.state).toBe('return');
  const c = b.update(10, { x: 100, y: 0 }, null);
  expect(c.move.x).toBeGreaterThan(0); // back toward wp1 (300,0), not home (0,0)
  walk(b, { x: 100, y: 0 }, null, 8000);
  expect(b.state).toBe('idle');
});

test('leash for a patrol is measured from its current waypoint', () => {
  const route = [{ x: 0, y: 0 }, { x: 2000, y: 0 }];
  const b = new EnemyBrain(ENEMIES.shambler, route[0], () => 0, route);
  // far from home but close to the waypoint it is heading to: keeps chasing
  b.update(10, { x: 1900, y: 0 }, { x: 1950, y: 100 });
  b.update(10, { x: 1900, y: 0 }, { x: 1950, y: 100 });
  expect(b.state).not.toBe('return');
});

test('alert() wakes an idle enemy and ignores a dead one', () => {
  const h = mk('hound');
  h.b.alert(home, { x: 400, y: 0 });
  expect(h.b.state).toBe('chase');
  const d = mk('hound');
  d.b.takeDamage(999, 0);
  d.b.alert(home, { x: 400, y: 0 });
  expect(d.b.state).toBe('dead');
});

test('alert() ignores a hero beyond the leash and an enemy already returning', () => {
  const h = mk('hound');
  h.b.alert(home, { x: ENEMIES.hound.leashRadius + 50, y: 0 });
  expect(h.b.state).toBe('idle');
  h.b.update(10, home, { x: 100, y: 0 });
  expect(h.b.state).toBe('chase');
  h.b.update(10, home, null);
  expect(h.b.state).toBe('return');
  h.b.alert({ x: 50, y: 0 }, { x: 100, y: 0 });
  expect(h.b.state).toBe('return');
});

test('a patrol that spots the hero early on a leg longer than its leash keeps chasing', () => {
  const route = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
  const b = new EnemyBrain(ENEMIES.shambler, route[0], () => 0, route);
  const self = { x: 50, y: 0 };
  b.update(10, self, { x: 50, y: 150 });
  expect(b.state).toBe('chase');
  for (let i = 0; i < 5; i++) b.update(10, self, { x: 50, y: 150 });
  expect(b.state).not.toBe('return');
});

test('a patrol gives up once dragged a leash away from its route, and returns to the route', () => {
  const route = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
  const b = new EnemyBrain(ENEMIES.shambler, route[0], () => 0, route);
  const far = { x: 400, y: ENEMIES.shambler.leashRadius + 20 };
  b.update(10, far, { x: 400, y: far.y + 50 });
  b.update(10, far, { x: 400, y: far.y + 50 });
  expect(b.state).toBe('return');
  const c = b.update(10, far, { x: 400, y: far.y + 50 });
  expect(c.move.y).toBeLessThan(0); // straight back to the route
  expect(Math.abs(c.move.x)).toBeLessThan(0.01);
});
