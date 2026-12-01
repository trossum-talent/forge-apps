// Resolver for the Master Plan screen. Reads Focus, runs the calculation, hands the UI a ready tree.
//
// `getPlan` only reads. `syncChanges` writes what a planner moved on the screen: plan item dates to
// Focus and to the twin work item in Jira, and moved team months to the team's draft plan in Focus.
import Resolver from '@forge/resolver';
import { moveTeamAllocation, readAllocations, readFocusAreas, readTeams, writeFocusAreaDates } from './focus';
import { readTwins, writeTwinDates } from './jira';
import {
  allocationWrites, buildTree, conflicts, dependencyBroken, groupAllocations, shiftDate, teamCapacity,
  PD_PER_PERSON_MONTH, RUN_AND_MAINTAIN,
} from './model.mjs';

const resolver = new Resolver();

// Links back to Focus, so a planner can open the row they are looking at.
//
// /focus/focus-area/<uuid> opens a focus area, and /focus/organization/<uuid> is what the `url`
// field of a Focus organisation returns.
const ORG_ROUTE = 'organization';
const uuidOf = (ari) => String(ari || '').split('/').pop();
const siteUrl = () => (process.env.FOCUS_SITE_URL || '').replace(/\/$/, '');
const focusAreaUrl = (id) => (siteUrl() && id ? `${siteUrl()}/focus/focus-area/${uuidOf(id)}` : null);
const organizationUrl = (id) => (siteUrl() && id ? `${siteUrl()}/focus/${ORG_ROUTE}/${uuidOf(id)}` : null);

/** Adds the Focus links and the Jira twin to every item of the tree, in place. */
const addLinks = (nodes, twins) => {
  for (const n of nodes) {
    n.url = focusAreaUrl(n.id);
    n.jira = twins.get(n.id) || null;
    for (const r of n.teamRows) r.team = { ...r.team, url: organizationUrl(r.team.id) };
    addLinks(n.children, twins);
  }
};

/**
 * Everything the grid needs, for one programme and one year.
 *
 * @param programme name of the programme to show, or null for every root item
 * @param year      fiscal year the figures are limited to
 */
resolver.define('getPlan', async ({ payload }) => {
  const year = payload?.year || String(new Date().getFullYear() + 1);
  const programme = payload?.programme || null;

  // Jira is read alongside Focus. If it fails the plan still shows, without twins and red lines.
  let jiraError = null;
  const [focusAreas, teams, jira] = await Promise.all([
    readFocusAreas(),
    readTeams(),
    readTwins().catch((e) => {
      jiraError = String(e.message || e);
      return { twins: new Map(), dependencies: [] };
    }),
  ]);
  const plannable = teams.filter((t) => t.people > 0);
  const rows = await readAllocations(plannable.map((t) => t.id));
  const grouped = groupAllocations(rows);

  // only the teams that actually carry something, so the grid has no empty columns
  const carrying = plannable.filter((t) => rows.some((r) => r.teamId === t.id));

  let shown = focusAreas.filter((f) => f.name !== RUN_AND_MAINTAIN);
  if (programme) {
    const root = focusAreas.find((f) => f.name === programme);
    if (root) {
      const keep = new Set([root.id]);
      let added = true;
      while (added) {
        added = false;
        for (const f of focusAreas) {
          if (f.parentId && keep.has(f.parentId) && !keep.has(f.id)) {
            keep.add(f.id);
            added = true;
          }
        }
      }
      shown = shown.filter((f) => keep.has(f.id));
    }
  }

  // The tree carries every month, so a bar can be drawn and moved across the year end. The load
  // against capacity is per fiscal year, for the year asked for and the one after it.
  const tree = buildTree(shown, grouped, carrying, {});
  const capacity = teamCapacity(carrying, focusAreas, grouped, { year });
  const nextYear = String(Number(year) + 1);
  const capacityNext = teamCapacity(carrying, focusAreas, grouped, { year: nextYear });
  addLinks(tree, jira.twins);

  const byId = new Map(focusAreas.map((f) => [f.id, f]));
  const shownIds = new Set(shown.map((f) => f.id));
  const dependencies = jira.dependencies
    .filter((d) => shownIds.has(d.from) || shownIds.has(d.to))
    .map((d) => ({
      ...d,
      fromName: byId.get(d.from)?.name,
      toName: byId.get(d.to)?.name,
      // for the detail panel, also when one end lies in a programme that is not shown
      fromUrl: jira.twins.get(d.from)?.url || null,
      toUrl: jira.twins.get(d.to)?.url || null,
      fromFocusUrl: focusAreaUrl(d.from),
      toFocusUrl: focusAreaUrl(d.to),
      fromStart: byId.get(d.from)?.start || null,
      fromEnd: byId.get(d.from)?.end || null,
      toStart: byId.get(d.to)?.start || null,
      toEnd: byId.get(d.to)?.end || null,
    }));
  const broken = dependencies
    .filter((d) => dependencyBroken(byId.get(d.from)?.end, byId.get(d.to)?.start))
    .map((d) => ({
      rule: 'Dependency',
      item: `${d.toName} (${d.toKey})`,
      detail: `starts ${byId.get(d.to)?.start}, before ${d.fromName} (${d.fromKey}) ends ${byId.get(d.from)?.end}`,
      size: 0,
    }));
  const drift = [...jira.twins.entries()]
    .filter(([id, t]) => shownIds.has(id) && byId.get(id) && (t.start !== byId.get(id).start || t.end !== byId.get(id).end))
    .map(([id, t]) => ({
      rule: 'Date drift',
      item: `${byId.get(id).name} (${t.key})`,
      detail: `Focus ${byId.get(id).start || 'none'} to ${byId.get(id).end || 'none'}, Jira ${t.start || 'none'} to ${t.end || 'none'}`,
      size: 0,
    }));

  return {
    year,
    // which programme this answer is for, so the screen can tell a fresh plan from the one before
    shown: programme || 'all',
    personDaysPerPersonMonth: PD_PER_PERSON_MONTH,
    programmes: focusAreas.filter((f) => f.level === 'Programme').map((f) => f.name).sort(),
    teams: carrying.map((t) => ({ id: t.id, name: t.name, people: t.people, url: organizationUrl(t.id) })),
    tree,
    capacity: {
      counts: capacity.counts.map((c) => ({
        team: c.team.name,
        url: organizationUrl(c.team.id),
        people: c.team.people,
        capacityPdMonth: c.capacityPdMonth,
        availablePdYear: c.availablePdYear,
        load: c.load,
        state: c.state,
        plannable: c.plannable,
      })),
      totalLoad: capacity.totalLoad,
      totalAvailable: capacity.totalAvailable,
      byYear: [
        { year, load: capacity.totalLoad, available: capacity.totalAvailable },
        { year: nextYear, load: capacityNext.totalLoad, available: capacityNext.totalAvailable },
      ],
    },
    dependencies,
    conflicts: [...conflicts(tree, capacity), ...broken, ...drift],
    jiraError,
    note: 'Load is computed here. The team total shown inside Focus adds a parent and its child together and reads higher.',
  };
});

/**
 * Write what the planner moved. Called in small batches, so one call stays inside the time limit.
 *
 * @param payload.items [{ id, delta }]            plan items moved by `delta` months
 * @param payload.teams [{ focusAreaId, teamId, delta }]  team months moved by `delta` months
 * @returns one result per change: { kind, id, ok, detail }
 */
resolver.define('syncChanges', async ({ payload }) => {
  const items = payload?.items || [];
  const teams = payload?.teams || [];
  const results = [];

  if (items.length) {
    const [focusAreas, jira] = await Promise.all([readFocusAreas(), readTwins()]);
    const byId = new Map(focusAreas.map((f) => [f.id, f]));
    await Promise.all(
      items.map(async ({ id, delta }) => {
        const f = byId.get(id);
        const twin = jira.twins.get(id);
        try {
          if (!f) throw new Error('plan item not found in Focus');
          const start = shiftDate(f.start, delta);
          const end = shiftDate(f.end, delta);
          await writeFocusAreaDates(id, start, end);
          if (twin) await writeTwinDates(twin.key, start, end);
          results.push({ kind: 'item', id, ok: true, detail: `${f.name}: ${start || 'no start'} to ${end || 'no end'}${twin ? `, ${twin.key} updated` : ', no Jira twin'}` });
        } catch (e) {
          results.push({ kind: 'item', id, ok: false, detail: `${f?.name || id}: ${String(e.message || e)}` });
        }
      }),
    );
  }

  // one team after the other: two moves of the same team would otherwise race on its plan
  for (const { focusAreaId, teamId, delta } of teams) {
    try {
      await moveTeamAllocation(teamId, focusAreaId, (months) => allocationWrites(months, delta));
      results.push({ kind: 'team', id: `${focusAreaId}|${teamId}`, ok: true, detail: `moved by ${delta} months` });
    } catch (e) {
      results.push({ kind: 'team', id: `${focusAreaId}|${teamId}`, ok: false, detail: String(e.message || e) });
    }
  }
  return { results };
});

export const handler = resolver.getDefinitions();
