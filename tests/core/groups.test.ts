import { expect, test } from 'vitest';
import { membersToAlert, type GroupMember } from '../../src/core/groups';

const m = (group: string | undefined, o: Partial<GroupMember> = {}): GroupMember => ({ group, engaged: false, dead: false, diedNow: false, ...o });

test('one engaged member alerts the rest of its group only', () => {
  expect(membersToAlert([m('a', { engaged: true }), m('a'), m('b'), m('a')])).toEqual([1, 3]);
});

test('a member dying this frame alerts the group', () => {
  expect(membersToAlert([m('a', { dead: true, diedNow: true }), m('a')])).toEqual([1]);
});

test('dead members are never alerted and ungrouped enemies never alert others', () => {
  expect(membersToAlert([m(undefined, { engaged: true }), m(undefined), m('a', { dead: true }), m('a')])).toEqual([]);
  expect(membersToAlert([m('a', { engaged: true }), m('a', { dead: true })])).toEqual([]);
});
