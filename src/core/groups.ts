export interface GroupMember {
  group?: string;
  /** Awake and fighting: not idle, returning or dead. */
  engaged: boolean;
  dead: boolean;
  /** Died on this frame. */
  diedNow: boolean;
}

/** Indices of living, not-yet-engaged members whose group has a member that is fighting or just died. */
export function membersToAlert(ms: GroupMember[]): number[] {
  const loud = new Set<string>();
  for (const m of ms) if (m.group && (m.diedNow || (m.engaged && !m.dead))) loud.add(m.group);
  const out: number[] = [];
  ms.forEach((m, i) => {
    if (m.group && loud.has(m.group) && !m.dead && !m.engaged) out.push(i);
  });
  return out;
}
