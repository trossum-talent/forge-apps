// Focus reads for the Master Plan screen.
//
// Forge has no Focus scope and no Focus module, so the app calls the site gateway as declared
// egress with Basic auth: the account email and a classic API token, both held in encrypted Forge
// variables.
//
//   forge variables set --encrypt FOCUS_API_TOKEN <api-token>
//   forge variables set --encrypt FOCUS_EMAIL <account email>
//   forge variables set FOCUS_SITE_URL https://your-site.atlassian.net
//   forge variables set FOCUS_CLOUD_ID <your-cloud-id>
//
// Organisations and plans sit on the internal Mercury GraphQL surface, every field needs
// @optIn(to: "Mercury"), and every operation must be named. Internal means no supported contract:
// fine for a prototype, not for production.

export const config = () => {
  const site = (process.env.FOCUS_SITE_URL || '').replace(/\/$/, '');
  const email = process.env.FOCUS_EMAIL;
  const token = process.env.FOCUS_API_TOKEN;
  const cloudId = process.env.FOCUS_CLOUD_ID;
  if (!site || !email || !token || !cloudId) {
    throw new Error('Focus is not configured: set FOCUS_SITE_URL, FOCUS_EMAIL, FOCUS_API_TOKEN and FOCUS_CLOUD_ID.');
  }
  return { site, cloudId, auth: `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}` };
};

/** One named GraphQL operation against the site gateway. */
export const gql = async (query, variables) => {
  const { site, auth, cloudId } = config();
  const name = /(?:query|mutation)\s+(\w+)/.exec(query)?.[1];
  if (!name) throw new Error('the gateway rejects an anonymous operation, give it a name');
  const res = await fetch(`${site}/gateway/api/graphql`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: query.replaceAll('$CLOUD', cloudId), operationName: name, variables }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Focus GraphQL returned ${res.status}: ${text.slice(0, 300)}`);
  const body = JSON.parse(text);
  if (body.errors?.length) throw new Error(`Focus GraphQL: ${body.errors.map((e) => e.message).join('; ').slice(0, 400)}`);
  return body.data;
};

const pageAll = async (query, pick, variables) => {
  const out = [];
  let after;
  for (let guard = 0; guard < 50; guard += 1) {
    const data = await gql(query, { ...variables, after });
    const conn = pick(data);
    out.push(...conn.edges.map((e) => e.node));
    if (!conn.pageInfo?.hasNextPage) return out;
    after = conn.pageInfo.endCursor;
  }
  throw new Error('paging did not end');
};

/** The plan hierarchy. `level` is the focus area type name, for example Theme or Phase. */
export const readFocusAreas = async () => {
  const nodes = await pageAll(
    `query PlanFocusAreas($after: String) {
       mercury { focusAreas(cloudId: "$CLOUD", first: 100, after: $after) @optIn(to: "Mercury") {
         edges { node { id name archived focusAreaType { name hierarchyLevel } parent { id }
           startDate { startDate } targetDate { targetDate } } }
         pageInfo { hasNextPage endCursor } } } }`,
    (d) => d.mercury.focusAreas,
  );
  return nodes.filter((n) => !n.archived).map((n) => ({
    id: n.id,
    name: n.name,
    // Focus returns '2027-06-25T00:00'; the screen works in days
    start: n.startDate?.startDate?.slice(0, 10) || null,
    end: n.targetDate?.targetDate?.slice(0, 10) || null,
    level: n.focusAreaType?.name || null,
    hierarchyLevel: n.focusAreaType?.hierarchyLevel ?? null,
    parentId: n.parent?.id || null,
  }));
};

/** Teams, with the number of people that make up their capacity. Role slots carry no names. */
export const readTeams = async () => {
  const nodes = await pageAll(
    `query PlanOrganizations($after: String) {
       mercury_organizations { organizationsSearch(cloudId: "$CLOUD", first: 100, after: $after) @optIn(to: "Mercury") {
         edges { node { id name organizationType { name } parent { id } } }
         pageInfo { hasNextPage endCursor } } } }`,
    (d) => d.mercury_organizations.organizationsSearch,
  );
  const teams = nodes.filter((n) => n.organizationType?.name === 'Team');

  // membership count per team, in batches, which is the capacity in people
  const people = new Map();
  const batches = [];
  for (let i = 0; i < teams.length; i += 25) batches.push(teams.slice(i, i + 25).map((t) => t.id));
  // the batches run side by side: one after the other they made the screen wait over ten seconds
  const answers = await Promise.all(
    batches.map((ids) =>
      gql(
        `query PlanMemberships($ids: [ID!]!) {
           mercury_organizations { organizations(ids: $ids) @optIn(to: "Mercury") {
             id memberships(first: 1) { totalCount } } } }`,
        { ids },
      ),
    ),
  );
  for (const data of answers) {
    for (const o of data.mercury_organizations.organizations) people.set(o.id, o.memberships?.totalCount || 0);
  }
  return teams.map((t) => ({ id: t.id, name: t.name, parentId: t.parent?.id || null, people: people.get(t.id) || 0 }));
};

/**
 * Allocation rows for the given teams: who is on which plan item, in which month, how many people.
 *
 * One plan covers one fiscal year, so a rolling horizon spans two plans per team. A draft is the
 * working copy and a baseline the current plan; both are read here, with the draft winning.
 */
export const readAllocations = async (teamIds) => {
  const rows = [];
  const batches = [];
  for (let i = 0; i < teamIds.length; i += 20) batches.push(teamIds.slice(i, i + 20));
  const answers = await Promise.all(
    batches.map((ids) =>
      gql(
        `query PlanPlans($ids: [ID!]!) {
           mercury_organizations { organizations(ids: $ids) @optIn(to: "Mercury") {
             id
             plans { plans { edges { node {
               id type startDate
               focusAreaLinks { focusAreaLinks { edges { node {
                 focusArea { id }
                 memberCountAllocations { period memberCount }
               } } } }
             } } } }
           } } }`,
        { ids },
      ),
    ),
  );
  for (const data of answers) {
    for (const org of data.mercury_organizations.organizations) {
      const plans = org.plans?.plans?.edges?.map((e) => e.node) || [];
      // a draft replaces the baseline for the same fiscal year
      const chosen = new Map();
      for (const p of plans) {
        const year = (p.startDate || '').slice(0, 4);
        const current = chosen.get(year);
        if (!current || (p.type === 'DRAFT' && current.type !== 'DRAFT')) chosen.set(year, p);
      }
      for (const p of chosen.values()) {
        for (const link of p.focusAreaLinks?.focusAreaLinks?.edges?.map((e) => e.node) || []) {
          for (const a of link.memberCountAllocations || []) {
            if (!a.memberCount) continue;
            rows.push({ focusAreaId: link.focusArea.id, teamId: org.id, month: (a.period || '').slice(0, 7), people: a.memberCount });
          }
        }
      }
    }
  }
  return rows;
};

// ---------------------------------------------------------------------------------------------
// Writes. Used by Sync only, after a planner has moved bars on the screen.
// ---------------------------------------------------------------------------------------------

const check = (payload, what) => {
  if (!payload?.success) throw new Error(`${what}: ${(payload?.errors || []).map((e) => e.message).join('; ') || 'not confirmed'}`);
};

/**
 * New start and end date for a plan item. Dates are 'YYYY-MM-DD'.
 *
 * The two mutations differ: the start date takes the full id and no cloud id, the target date takes
 * the bare UUID and the cloud id. Both want 'YYYY-MM-DDT00:00'.
 */
export const writeFocusAreaDates = async (id, start, end) => {
  if (start) {
    const d = await gql(
      `mutation PlanStart($i: MercuryUpdateFocusAreaStartDateInput!) {
         mercury { updateFocusAreaStartDate(input: $i) @optIn(to: "Mercury") { success errors { message } } } }`,
      { i: { id, startDate: `${start}T00:00`, startDateType: 'DAY' } },
    );
    check(d.mercury.updateFocusAreaStartDate, 'Focus start date');
  }
  if (end) {
    const d = await gql(
      `mutation PlanTarget($i: MercuryUpdateFocusAreaTargetDateInput!) {
         mercury { updateFocusAreaTargetDate(input: $i) @optIn(to: "Mercury") { success errors { message } } } }`,
      { i: { cloudId: config().cloudId, id: id.split('/').pop(), targetDate: `${end}T00:00`, targetDateType: 'DAY' } },
    );
    check(d.mercury.updateFocusAreaTargetDate, 'Focus target date');
  }
};

const readTeamPlans = async (teamId) => {
  const data = await gql(
    `query PlanTeamPlans($ids: [ID!]!) {
       mercury_organizations { organizations(ids: $ids) @optIn(to: "Mercury") {
         plans { plans { edges { node { id type startDate
           focusAreaLinks { focusAreaLinks { edges { node { focusArea { id } memberCountAllocations { period memberCount } } } } }
         } } } } } } }`,
    { ids: [teamId] },
  );
  return data.mercury_organizations.organizations[0]?.plans?.plans?.edges?.map((e) => e.node) || [];
};

/**
 * Move one team's months on one plan item by whole months, in the team's draft plans.
 *
 * A plan covers one fiscal year, so a move across a year end writes two plans, and creates the
 * draft of the new year when the team has none. Only drafts are written; a baseline is read only.
 *
 * @param writes  a function (months) -> { year: [{ period, memberCount }] }, from the model
 * @returns the months as they stood before the move
 */
export const moveTeamAllocation = async (teamId, focusAreaId, writes) => {
  let plans = await readTeamPlans(teamId);
  const draftOf = (year) => plans.find((p) => p.type === 'DRAFT' && (p.startDate || '').startsWith(year));
  const current = (year) => draftOf(year) || plans.find((p) => (p.startDate || '').startsWith(year));

  // the series as the screen read it: per year the draft, else the baseline
  const months = {};
  for (const year of new Set(plans.map((p) => (p.startDate || '').slice(0, 4)))) {
    const link = current(year)?.focusAreaLinks?.focusAreaLinks?.edges?.map((e) => e.node).find((n) => n.focusArea.id === focusAreaId);
    for (const a of link?.memberCountAllocations || []) if (a.memberCount) months[(a.period || '').slice(0, 7)] = a.memberCount;
  }
  if (!Object.keys(months).length) throw new Error('no allocation found to move');

  for (const [year, series] of Object.entries(writes(months))) {
    if (!draftOf(year)) {
      const d = await gql(
        `mutation PlanDraft($i: MercuryCreateDraftPlanInput!) {
           mercury_plans { createDraftPlan(input: $i) @optIn(to: "Mercury") { success errors { message } } } }`,
        { i: { organizationId: teamId, fiscalYearStart: `${year}-01` } },
      );
      check(d.mercury_plans.createDraftPlan, `draft plan ${year}`);
      plans = await readTeamPlans(teamId);
    }
    const plan = draftOf(year);
    if (!plan) throw new Error(`no draft plan for ${year}`);
    const l = await gql(
      `mutation PlanLink($i: MercuryLinkFocusAreasToPlanInput!) {
         mercury_plans { linkFocusAreasToPlan(input: $i) @optIn(to: "Mercury") { success errors { message } } } }`,
      { i: { planId: plan.id, focusAreaIds: [focusAreaId] } },
    );
    check(l.mercury_plans.linkFocusAreasToPlan, `link in ${year}`);
    const a = await gql(
      `mutation PlanAllocate($i: MercurySetMemberCountAllocationsInput!) {
         mercury_plans { setPlanMemberCountAllocations(input: $i) @optIn(to: "Mercury") { success errors { message } } } }`,
      { i: { planId: plan.id, memberCountAllocations: [{ focusAreaId, memberCountAllocations: series }] } },
    );
    check(a.mercury_plans.setPlanMemberCountAllocations, `allocations ${year}`);
  }
  return months;
};
