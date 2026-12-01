// Sample data for the browser preview, built by the same model the resolver uses, so the preview
// cannot drift from the real screen.
//
// Acme Parcel is a fictional parcel delivery company. Every name, number and date here is made up.
import { buildTree, conflicts, dependencyBroken, groupAllocations, teamCapacity, PD_PER_PERSON_MONTH, RUN_AND_MAINTAIN } from '../../../src/model.mjs';

const SITE = 'https://your-site.atlassian.net';
const YEAR = '2027';
const NEXT = '2028';

const team = (slug, name, people) => ({ id: `ari:cloud:mercury::organization/${slug}`, name, people, url: `${SITE}/focus/organization/${slug}` });
const teams = [
  team('routing-engine', 'Routing Engine', 9),
  team('depot-systems', 'Depot Systems', 9),
  team('driver-apps', 'Driver Apps', 7),
  team('data-insights', 'Data Insights', 4),
];
const [ROUTING, DEPOT, APPS, DATA] = teams.map((t) => t.id);

const area = (slug, name, level, parent, start, end) => ({
  id: `ari:cloud:mercury::focus-area/${slug}`,
  slug,
  name,
  level,
  parentId: parent ? `ari:cloud:mercury::focus-area/${parent}` : null,
  start,
  end,
});
const focusAreas = [
  area('route-planner', 'Route Planner 2.0', 'Programme', null, '2027-01-01', '2028-06-30'),
  area('dynamic-routing', 'Dynamic routing', 'Theme', 'route-planner', '2027-01-01', '2027-12-31'),
  area('traffic-feed', 'Live traffic feed', 'Phase', 'dynamic-routing', '2027-01-01', '2027-05-31'),
  area('optimiser', 'Route optimiser v2', 'Phase', 'dynamic-routing', '2027-04-01', '2027-10-31'),
  area('regional-pilot', 'Pilot in two regions', 'Phase', 'dynamic-routing', '2027-11-01', '2027-12-31'),
  area('driver-experience', 'Driver experience', 'Theme', 'route-planner', '2027-01-01', '2028-03-31'),
  area('driver-app', 'New driver app', 'Phase', 'driver-experience', '2027-01-01', '2027-09-30'),
  area('proof-of-delivery', 'Photo proof of delivery', 'Phase', 'driver-experience', '2027-10-01', '2028-03-31'),
  area('pod-camera', 'Camera capture', 'Iteration', 'proof-of-delivery', '2027-10-01', '2027-12-31'),
  area('pod-signature', 'Signature fallback', 'Iteration', 'proof-of-delivery', '2028-01-01', '2028-03-31'),
  area('route-analytics', 'Route analytics', 'Theme', 'route-planner', '2027-06-01', '2028-06-30'),
  area('eta-dashboard', 'Delivery time dashboard', 'Phase', 'route-analytics', '2027-06-01', '2027-12-31'),
  // other programmes: in the programme list, and one of them blocks an item shown here
  area('depot-automation', 'Depot Automation', 'Programme', null, '2027-01-01', '2028-12-31'),
  area('sorter-upgrade', 'Sorter control upgrade', 'Theme', 'depot-automation', '2027-02-01', '2027-09-30'),
  area('live-tracking', 'Live Tracking', 'Programme', null, '2027-04-01', '2028-12-31'),
  area('electric-fleet', 'Electric Fleet', 'Programme', null, '2027-07-01', '2029-06-30'),
  area('locker-network', 'Parcel Lockers', 'Programme', null, '2028-01-01', '2029-12-31'),
  area('run', RUN_AND_MAINTAIN, 'Theme', null, null, null),
];
const fa = (slug) => focusAreas.find((f) => f.slug === slug);
const id = (slug) => fa(slug).id;

/** Every month from `first` to `last`, as 'YYYY-MM'. */
const months = (first, last) => {
  const out = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) [y, m] = [y + 1, 1];
  }
  return out;
};

/** Allocation rows that spread `personDays` evenly over the months, in people a month. */
const spread = (slug, teamId, personDays, first, last) => {
  const ms = months(first, last);
  const people = Math.round((personDays / PD_PER_PERSON_MONTH / ms.length) * 100) / 100;
  return ms.map((month) => ({ focusAreaId: id(slug), teamId, month, people }));
};

const rows = [
  // run and maintain: a flat share of each team, every month
  ...spread('run', ROUTING, 12 * 2 * PD_PER_PERSON_MONTH, '2027-01', '2027-12'),
  ...spread('run', DEPOT, 12 * 3 * PD_PER_PERSON_MONTH, '2027-01', '2027-12'),
  ...spread('run', APPS, 12 * 1 * PD_PER_PERSON_MONTH, '2027-01', '2027-12'),
  ...spread('run', DATA, 12 * 1 * PD_PER_PERSON_MONTH, '2027-01', '2027-12'),
  // Dynamic routing: the phases below add up to more than the theme's envelope
  ...spread('dynamic-routing', ROUTING, 1320, '2027-01', '2027-12'),
  ...spread('dynamic-routing', DATA, 120, '2027-01', '2027-06'),
  ...spread('traffic-feed', ROUTING, 400, '2027-01', '2027-05'),
  ...spread('traffic-feed', DATA, 120, '2027-01', '2027-06'),
  ...spread('optimiser', ROUTING, 840, '2027-04', '2027-10'),
  ...spread('regional-pilot', ROUTING, 240, '2027-11', '2027-12'),
  ...spread('regional-pilot', APPS, 80, '2027-11', '2027-12'),
  // Driver experience: fully broken down, but Driver Apps is planned above its capacity
  ...spread('driver-experience', APPS, 1560, '2027-01', '2027-12'),
  ...spread('driver-experience', DEPOT, 180, '2027-10', '2028-03'),
  ...spread('driver-app', APPS, 1080, '2027-01', '2027-09'),
  ...spread('proof-of-delivery', APPS, 480, '2027-10', '2028-03'),
  ...spread('proof-of-delivery', DEPOT, 180, '2027-10', '2028-03'),
  ...spread('pod-camera', APPS, 240, '2027-10', '2027-12'),
  ...spread('pod-signature', APPS, 200, '2028-01', '2028-03'),
  // Route analytics: no envelope typed yet, so the phase below raises nothing
  ...spread('eta-dashboard', DATA, 280, '2027-06', '2027-12'),
  // Depot Automation, not shown, but it counts against Depot Systems
  ...spread('sorter-upgrade', DEPOT, 1080, '2027-02', '2027-09'),
];

const grouped = groupAllocations(rows);
// the preview shows one programme, Route Planner 2.0, with everything below it
const rootOf = (f) => (f.parentId ? rootOf(focusAreas.find((x) => x.id === f.parentId)) : f);
const shown = focusAreas.filter((f) => rootOf(f).slug === 'route-planner');
const tree = buildTree(shown, grouped, teams, {});
const capacity = teamCapacity(teams, focusAreas, grouped, { year: YEAR });
const capacityNext = teamCapacity(teams, focusAreas, grouped, { year: NEXT });

// the Jira twins: one work item per plan item, in a project called PLAN
const KEYS = {
  'route-planner': 'PLAN-1',
  'dynamic-routing': 'PLAN-2',
  'traffic-feed': 'PLAN-3',
  optimiser: 'PLAN-4',
  'regional-pilot': 'PLAN-5',
  'driver-experience': 'PLAN-6',
  'driver-app': 'PLAN-7',
  'proof-of-delivery': 'PLAN-8',
  'pod-camera': 'PLAN-9',
  'pod-signature': 'PLAN-10',
  'route-analytics': 'PLAN-11',
  'eta-dashboard': 'PLAN-12',
  'sorter-upgrade': 'PLAN-20',
};
const twin = (slug) => (KEYS[slug] ? { key: KEYS[slug], url: `${SITE}/browse/${KEYS[slug]}` } : null);
const focusUrl = (slug) => `${SITE}/focus/focus-area/${slug}`;
const addLinks = (nodes) => nodes.forEach((n) => {
  n.url = focusUrl(n.slug);
  n.jira = twin(n.slug);
  addLinks(n.children);
});
addLinks(tree);

// `from` blocks `to`
const dependencies = [
  ['traffic-feed', 'optimiser'], // broken: the optimiser starts before the feed is done
  ['optimiser', 'regional-pilot'],
  ['driver-app', 'proof-of-delivery'],
  ['sorter-upgrade', 'regional-pilot'], // from a programme that is not shown
].map(([from, to]) => ({
  from: id(from),
  to: id(to),
  fromKey: KEYS[from],
  toKey: KEYS[to],
  fromName: fa(from).name,
  toName: fa(to).name,
  fromUrl: twin(from).url,
  toUrl: twin(to).url,
  fromFocusUrl: focusUrl(from),
  toFocusUrl: focusUrl(to),
  fromStart: fa(from).start,
  fromEnd: fa(from).end,
  toStart: fa(to).start,
  toEnd: fa(to).end,
}));

const broken = dependencies
  .filter((d) => dependencyBroken(d.fromEnd, d.toStart))
  .map((d) => ({
    rule: 'Dependency',
    item: `${d.toName} (${d.toKey})`,
    detail: `starts ${d.toStart}, before ${d.fromName} (${d.fromKey}) ends ${d.fromEnd}`,
    size: 0,
  }));
// one twin whose due date was changed in Jira and no longer matches Focus
const drift = [{
  rule: 'Date drift',
  item: `${fa('eta-dashboard').name} (${KEYS['eta-dashboard']})`,
  detail: `Focus ${fa('eta-dashboard').start} to ${fa('eta-dashboard').end}, Jira ${fa('eta-dashboard').start} to 2028-01-31`,
  size: 0,
}];

export const sample = {
  year: YEAR,
  shown: 'Route Planner 2.0',
  personDaysPerPersonMonth: PD_PER_PERSON_MONTH,
  programmes: focusAreas.filter((f) => f.level === 'Programme').map((f) => f.name).sort(),
  teams: teams.map((t) => ({ id: t.id, name: t.name, people: t.people, url: t.url })),
  tree,
  capacity: {
    counts: capacity.counts.map((c) => ({
      team: c.team.name,
      url: c.team.url,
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
      { year: YEAR, load: capacity.totalLoad, available: capacity.totalAvailable },
      { year: NEXT, load: capacityNext.totalLoad, available: capacityNext.totalAvailable },
    ],
  },
  dependencies,
  conflicts: [...conflicts(tree, capacity), ...broken, ...drift],
  note: 'Sample data for Acme Parcel, a fictional company. Load is computed here; the team total shown inside Focus adds a parent and its child together and reads higher.',
};
