import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocationWrites, buildTree, compare, conflicts, dependencyBroken, gapDays, groupAllocations, moveSet,
  outsideParent, shiftDate, shiftMonth, teamCapacity, toPersonDays, RUN_AND_MAINTAIN,
} from '../src/model.mjs';

const row = (focusAreaId, teamId, month, people) => ({ focusAreaId, teamId, month, people });

test('people a month become person days at 20 a person', () => {
  assert.equal(toPersonDays(1), 20);
  assert.equal(toPersonDays(0.25), 5);
});

test('allocations group by item and team, with a person day total', () => {
  const g = groupAllocations([row('a', 't', '2027-01', 1), row('a', 't', '2027-02', 0.5), row('a', 't', '2027-03', 0)]);
  assert.deepEqual(g.get('a').get('t'), { months: { '2027-01': 1, '2027-02': 0.5 }, personDays: 30 });
});

test('compare tells over, equal, under, untyped and none apart', () => {
  assert.equal(compare(100, 120), 'over');
  assert.equal(compare(100, 100), 'equal');
  assert.equal(compare(100, 40), 'under');
  assert.equal(compare(0, 40), 'untyped');
  assert.equal(compare(100, 0), 'none');
});

test('a parent keeps its own number and is compared with its children', () => {
  const areas = [
    { id: 'p', name: 'Parent', level: 'Theme', parentId: null },
    { id: 'c1', name: 'Child one', level: 'Phase', parentId: 'p' },
    { id: 'c2', name: 'Child two', level: 'Phase', parentId: 'p' },
  ];
  const g = groupAllocations([
    row('p', 't', '2027-01', 5), // 100 PD
    row('c1', 't', '2027-01', 3), // 60 PD
    row('c2', 't', '2027-02', 3), // 60 PD
  ]);
  const [p] = buildTree(areas, g, [{ id: 't', name: 'Team' }]);
  assert.equal(p.own, 100);
  assert.equal(p.below, 120);
  assert.equal(p.state, 'over');
  assert.equal(p.teamRows[0].state, 'over');
  assert.equal(p.children.length, 2);

  const found = conflicts([p], { counts: [] });
  assert.equal(found.length, 2);
  assert.equal(found[0].rule, 'Envelope');
  assert.equal(found[0].size, 20);
});

test('capacity is the team minus run and maintain, and load counts theme items only', () => {
  const areas = [
    { id: 'run', name: RUN_AND_MAINTAIN, level: 'Theme', parentId: null },
    { id: 'th', name: 'A theme', level: 'Theme', parentId: null },
    { id: 'ph', name: 'A phase', level: 'Phase', parentId: 'th' },
  ];
  const months = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
  const g = groupAllocations([
    ...months.map((m) => row('run', 't', m, 2)),
    ...months.map((m) => row('th', 't', m, 4)), // 960 PD
    ...months.map((m) => row('ph', 't', m, 4)), // not counted again
  ]);
  const cap = teamCapacity([{ id: 't', name: 'Team', people: 6 }], areas, g, { year: '2027' });
  const [c] = cap.counts;
  assert.equal(c.capacityPdMonth, 120);
  assert.equal(c.availablePdYear, 960);
  assert.equal(c.load, 960);
  assert.equal(c.state, 'warning');
  assert.equal(c.plannable, true);
});

test('a small team with load is raised as a conflict', () => {
  const found = conflicts([], { counts: [{ team: { name: 'Small', people: 3 }, load: 50, availablePdYear: 500, state: 'ok', plannable: false }] });
  assert.deepEqual(found.map((f) => f.rule), ['Small team']);
});

test('months and dates move by whole months', () => {
  assert.equal(shiftMonth('2027-11', 3), '2028-02');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftDate('2027-01-31', 1), '2027-02-28');
  assert.equal(shiftDate('2027-02-28', 1), '2027-03-31');
  assert.equal(shiftDate('2027-01-15', 2), '2027-03-15');
  assert.equal(shiftDate(null, 2), null);
});

test('a move across the year end writes twelve months for both years', () => {
  const out = allocationWrites({ '2027-11': 1, '2027-12': 1 }, 1);
  assert.deepEqual(Object.keys(out), ['2027', '2028']);
  assert.equal(out['2027'].length, 12);
  assert.equal(out['2027'][10].memberCount, 0);
  assert.equal(out['2027'][11].memberCount, 1);
  assert.equal(out['2028'][0].memberCount, 1);
});

test('dependencies: broken, gap and parent bounds', () => {
  assert.equal(dependencyBroken('2027-05-31', '2027-04-01'), true);
  assert.equal(dependencyBroken('2027-03-31', '2027-04-01'), false);
  assert.equal(gapDays('2027-03-31', '2027-04-01'), 1);
  assert.equal(gapDays('2027-04-10', '2027-04-01'), -9);
  assert.equal(gapDays(null, '2027-04-01'), null);
  assert.equal(outsideParent({ start: '2027-01-01', end: '2027-12-31' }, { start: '2027-02-01', end: '2027-12-31' }), true);
  assert.equal(outsideParent({ start: '2027-03-01', end: '2027-06-30' }, { start: '2027-02-01', end: '2027-12-31' }), false);
});

test('a move takes the children and everything down the chain of blocks', () => {
  const kids = { a: ['a1'], a1: [], b: ['b1'], b1: [], c: [] };
  const deps = [{ from: 'a1', to: 'b' }, { from: 'b1', to: 'c' }, { from: 'c', to: 'x' }];
  const got = moveSet('a', (id) => kids[id], deps, (id) => id in kids);
  assert.deepEqual([...got].sort(), ['a', 'a1', 'b', 'b1', 'c']);
});
