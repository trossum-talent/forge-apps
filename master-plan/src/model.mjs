// The calculation behind the Master Plan screen.
//
// Focus stores people a month. Planners work in person days. One setting converts between them:
// 1 person = PD_PER_PERSON_MONTH person days a month, the same for every month, so a plan never
// moves because February is short.
//
// Two rules matter and neither is something Focus does:
//   1. A plan item keeps its own number and is COMPARED with the items below it. Focus adds a
//      parent and its child together, which overstates a team planned on several levels.
//   2. Capacity available for programmes is the team's capacity minus its run and maintain row.
//      Without that, a team looks free for work it already spends on keeping systems running.
//
// Everything here is a pure function of the data the resolver read, so it is covered by test/model.test.mjs.

export const PD_PER_PERSON_MONTH = 20;
export const RUN_AND_MAINTAIN = 'Run and maintain';
export const WARNING_RATIO = 0.9;
export const SMALL_TEAM_FLOOR = 5;

/** Person days from people a month. Rounded to two decimals, since a member count carries two. */
export const toPersonDays = (people) => Math.round(people * PD_PER_PERSON_MONTH * 100) / 100;

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Allocation rows, grouped for the grid.
 *
 * @param rows {Array<{focusAreaId, teamId, month, people}>}
 * @returns a lookup: focus area id -> team id -> { months, personDays }
 */
export const groupAllocations = (rows) => {
  const out = new Map();
  for (const r of rows) {
    if (!r.people) continue;
    if (!out.has(r.focusAreaId)) out.set(r.focusAreaId, new Map());
    const byTeam = out.get(r.focusAreaId);
    if (!byTeam.has(r.teamId)) byTeam.set(r.teamId, { months: {}, personDays: 0 });
    const cell = byTeam.get(r.teamId);
    cell.months[r.month] = r.people;
    cell.personDays = round2(cell.personDays + toPersonDays(r.people));
  }
  return out;
};

/** Person days a team carries on one item, optionally limited to a year. */
export const teamPersonDays = (grouped, focusAreaId, teamId, year) => {
  const cell = grouped.get(focusAreaId)?.get(teamId);
  if (!cell) return 0;
  if (!year) return cell.personDays;
  return round2(sum(Object.entries(cell.months).filter(([m]) => m.startsWith(year)).map(([, p]) => toPersonDays(p))));
};

/** An item's own number: the sum of its own team rows. */
export const ownPersonDays = (grouped, focusAreaId, year) => {
  const byTeam = grouped.get(focusAreaId);
  if (!byTeam) return 0;
  return round2(sum([...byTeam.keys()].map((t) => teamPersonDays(grouped, focusAreaId, t, year))));
};

/**
 * Build the tree the grid renders.
 *
 * @param focusAreas {Array<{id, name, level, parentId}>}
 * @param grouped    from groupAllocations
 * @param teams      {Array<{id, name}>} in the order the columns should appear
 */
export const buildTree = (focusAreas, grouped, teams, { year } = {}) => {
  const children = new Map();
  for (const f of focusAreas) {
    const key = f.parentId || null;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(f);
  }

  const node = (f, depth) => {
    const kids = (children.get(f.id) || []).map((c) => node(c, depth + 1));
    const own = ownPersonDays(grouped, f.id, year);
    const below = round2(sum(kids.map((k) => k.own)));
    const teamRows = teams
      .map((t) => {
        const pd = teamPersonDays(grouped, f.id, t.id, year);
        const belowTeam = round2(sum(kids.map((k) => teamPersonDays(grouped, k.id, t.id, year))));
        if (!pd && !belowTeam) return null;
        // the months are what the timeline draws its bar from
        const all = grouped.get(f.id)?.get(t.id)?.months || {};
        const months = Object.fromEntries(Object.entries(all).filter(([m]) => !year || m.startsWith(year)));
        return { team: t, personDays: pd, below: belowTeam, state: compare(pd, belowTeam), months };
      })
      .filter(Boolean);
    // the item's own bar spans every month any of its teams is on it
    const months = Object.assign({}, ...teamRows.map((r) => r.months));
    return { ...f, depth, own, below, state: compare(own, below), teamRows, months, children: kids };
  };

  return (children.get(null) || []).map((f) => node(f, 0));
};

/**
 * How an item's own number compares with what sits below it.
 *   over    the items below exceed the envelope, shown in red
 *   equal   fully broken down
 *   under   part of the envelope is not broken down yet, shown plain
 *   untyped no envelope at this level yet, so there is nothing to break
 *   none    nothing below
 *
 * An item with no person days of its own has no envelope, it is not an envelope of zero: planners
 * type the number on the screen, and most levels above the theme carry none yet. Reading that as
 * zero made every roll-up an overrun and buried the real conflicts.
 */
export const compare = (own, below) => {
  if (!below) return 'none';
  if (!own) return 'untyped';
  if (below > own) return 'over';
  if (below === own) return 'equal';
  return 'under';
};

/**
 * Team load and the capacity it is measured against.
 *
 * Only the rows that consume capacity count. By default those are the rows on items at
 * `capacityLevel`, optionally limited by a cut-off.
 */
export const teamCapacity = (teams, focusAreas, grouped, { year, capacityLevel = 'Theme', cutoff } = {}) => {
  const byId = new Map(focusAreas.map((f) => [f.id, f]));
  const runItem = focusAreas.find((f) => f.name === RUN_AND_MAINTAIN);

  const counts = teams.map((t) => {
    const capacityPdMonth = toPersonDays(t.people || 0);
    const runPeople = runItem ? Object.values(grouped.get(runItem.id)?.get(t.id)?.months || {})[0] || 0 : 0;
    const availablePdMonth = round2(capacityPdMonth - toPersonDays(runPeople));
    const load = round2(
      sum(
        focusAreas
          .filter((f) => f.level === capacityLevel && f.name !== RUN_AND_MAINTAIN)
          .filter((f) => !cutoff || cutoff(f))
          .map((f) => teamPersonDays(grouped, f.id, t.id, year)),
      ),
    );
    const availablePdYear = round2(availablePdMonth * 12);
    return {
      team: t,
      capacityPdMonth,
      availablePdMonth,
      availablePdYear,
      load,
      plannable: (t.people || 0) > SMALL_TEAM_FLOOR,
      state: load > availablePdYear ? 'over' : load > availablePdYear * WARNING_RATIO ? 'warning' : 'ok',
    };
  });

  return {
    counts,
    totalLoad: round2(sum(counts.map((c) => c.load))),
    totalAvailable: round2(sum(counts.map((c) => c.availablePdYear))),
    byId,
  };
};

/** The conflicts that need no data beyond the plan: envelopes, team load and small teams. */
export const conflicts = (tree, capacity) => {
  const out = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.state === 'over') {
        out.push({ rule: 'Envelope', item: n.name, detail: `${n.below} person days below an envelope of ${n.own}`, size: round2(n.below - n.own) });
      }
      for (const r of n.teamRows) {
        if (r.state === 'over') {
          out.push({ rule: 'Envelope', item: `${n.name} · ${r.team.name}`, detail: `${r.below} below ${r.personDays}`, size: round2(r.below - r.personDays) });
        }
      }
      walk(n.children);
    }
  };
  walk(tree);
  for (const c of capacity.counts) {
    if (c.state === 'over') {
      out.push({ rule: 'Team load', item: c.team.name, detail: `${c.load} person days against ${c.availablePdYear} available`, size: round2(c.load - c.availablePdYear) });
    }
    if (!c.plannable && c.load) {
      out.push({ rule: 'Small team', item: c.team.name, detail: `planned on its own with ${c.team.people} people`, size: 0 });
    }
  }
  return out.sort((a, b) => b.size - a.size);
};

// ---------------------------------------------------------------------------------------------
// Moving things in time. The screen moves bars by whole months, because allocations are monthly.
// ---------------------------------------------------------------------------------------------

/** '2027-11' moved by 3 months is '2028-02'. */
export const shiftMonth = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  const n = y * 12 + (m - 1) + delta;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
};

const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * A day moved by whole months. The last day of a month stays the last day of the new month, and a
 * day that does not exist there (31 in a 30 day month) is pulled back to the month end.
 */
export const shiftDate = (date, delta) => {
  if (!date || !delta) return date || null;
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  const [ny, nm] = shiftMonth(`${y}-${String(m).padStart(2, '0')}`, delta).split('-').map(Number);
  const day = d === daysIn(y, m) ? daysIn(ny, nm) : Math.min(d, daysIn(ny, nm));
  return `${ny}-${String(nm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

/** A month series { '2027-02': 0.4, ... } moved by whole months. */
export const shiftSeries = (months, delta) =>
  Object.fromEntries(Object.entries(months || {}).map(([m, v]) => [shiftMonth(m, delta), v]));

/**
 * What to write to Focus when a team's months on one plan item move: for every fiscal year the old
 * or the new series touches, all twelve months, zero where nothing is planned any more.
 *
 * @returns { '2027': [{ period: '2027-01-01', memberCount }, ...], ... }
 */
export const allocationWrites = (months, delta) => {
  const moved = shiftSeries(months, delta);
  const years = new Set([...Object.keys(months || {}), ...Object.keys(moved)].map((m) => m.slice(0, 4)));
  const out = {};
  for (const y of [...years].sort()) {
    out[y] = Array.from({ length: 12 }, (_, i) => {
      const month = `${y}-${String(i + 1).padStart(2, '0')}`;
      return { period: `${month}-01`, memberCount: moved[month] || 0 };
    });
  }
  return out;
};

/** True when a blocker ends after the item it blocks starts. Dates are 'YYYY-MM-DD'. */
export const dependencyBroken = (blockerEnd, blockedStart) => Boolean(blockerEnd && blockedStart && blockerEnd > blockedStart);

/** True when a child's dates leave its parent's dates. */
export const outsideParent = (child, parent) =>
  Boolean(
    child && parent && ((child.start && parent.start && child.start < parent.start) || (child.end && parent.end && child.end > parent.end)),
  );

/**
 * Everything that moves when a plan item is moved: the item, everything below it, every item that
 * one of those blocks, everything below that, and so on down the chain.
 *
 * @param rootId       the item being moved
 * @param childrenOf   (id) => ids of the items directly below it
 * @param dependencies [{ from, to }] where `from` blocks `to`
 * @param known        (id) => false for an item that is not on the screen and so cannot follow
 * @returns Set of item ids, the root included
 */
export const moveSet = (rootId, childrenOf, dependencies, known = () => true) => {
  const out = new Set();
  const queue = [rootId];
  while (queue.length) {
    const id = queue.pop();
    if (out.has(id)) continue;
    out.add(id);
    for (const child of childrenOf(id) || []) queue.push(child);
    for (const d of dependencies) if (d.from === id && known(d.to)) queue.push(d.to);
  }
  return out;
};

/** Days between the end of a blocker and the start of what it blocks. Negative when broken, null without dates. */
export const gapDays = (blockerEnd, blockedStart) => {
  if (!blockerEnd || !blockedStart) return null;
  const day = (v) => Date.UTC(...v.slice(0, 10).split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
  return Math.round((day(blockedStart) - day(blockerEnd)) / 86400000);
};
