/** How many helpers a summon brings now: up to `count`, never above `maxAlive` alive at once. */
export function canSummon(alive: number, s: { count: number; maxAlive: number }): number {
  return Math.max(0, Math.min(s.count, s.maxAlive - alive));
}
