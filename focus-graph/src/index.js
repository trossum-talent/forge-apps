import Resolver from '@forge/resolver';

/* Reads the Focus areas of the site the app is installed on, read only.
   Route 1 (default): Mercury GraphQL on the site gateway with Basic auth from encrypted Forge variables
   FOCUS_EMAIL and FOCUS_API_TOKEN (a classic API token; it is account wide, so one pair serves every site).
   Everyone who opens the app sees Focus as that account does. Demo only, not a supported contract.
   Route 2 (Forge scopes, no token) is closed: forge lint rejects read:focus-areas:focus (26 Nov 2026). */

const resolver = new Resolver();

const AREAS = `query FgFocusAreas($cloudId: ID!, $after: String) {
  mercury { focusAreas(cloudId: $cloudId, first: 100, after: $after) @optIn(to: "Mercury") {
    edges { node { id name url archived
      focusAreaType { name hierarchyLevel } parent { id }
      status { key displayName } health { key displayName }
      owner { name }
      linkedWorkSummary @optIn(to: "MercuryFocusAreaLinkedWorkSummary") { count }
      linkedGoals(first: 50) @optIn(to: "GraphStoreFocusAreaHasAtlasGoal") {
        edges { node { __typename ... on TownsquareGoal { id name url state { value label } } } } }
      mercuryAsks(first: 50) { asks { edges { node { ... on MercuryAsk { id name url askStatus status { name } } } } } }
      costSummary(startYearMonth: "2026-01", endYearMonth: "2028-12") @optIn(to: "MercuryFocusAreaCostSummary") {
        financialVersionCostSummaries { total { amount currency } financialVersion { name } } }
      benefitSummary(startYearMonth: "2026-01", endYearMonth: "2028-12") @optIn(to: "MercuryFocusAreaBenefitSummary") {
        returnOnInvestment financialVersionBenefitSummaries { total { amount currency } financialVersion { name } } }
    } }
    pageInfo { hasNextPage endCursor } } } }`;

const uuid = (ari) => (ari || '').split('/').pop() || null;
const money = (list) => (list || []).map((s) => ({
  version: s.financialVersion?.name || 'Total', amount: Number(s.total?.amount || 0), currency: s.total?.currency || '',
})).filter((s) => s.amount);

function normalise(n) {
  return {
    id: uuid(n.id), name: n.name, url: n.url || null,
    type: n.focusAreaType?.name || 'Focus area', typeLevel: n.focusAreaType?.hierarchyLevel ?? null,
    parent: uuid(n.parent?.id),
    status: n.status?.displayName || null, statusKey: n.status?.key || null,
    healthKey: n.health?.key || null, owner: n.owner?.name || null,
    workCount: n.linkedWorkSummary?.count ?? 0,
    goals: (n.linkedGoals?.edges || []).map((e) => e.node).filter((g) => g && g.name)
      .map((g) => ({ id: g.id, name: g.name, url: g.url || null, state: g.state?.value || null, label: g.state?.label || null })),
    asks: (n.mercuryAsks?.asks?.edges || []).map((e) => e.node).filter((a) => a && a.name)
      .map((a) => ({ id: a.id, name: a.name, url: a.url || null, status: a.status?.name || a.askStatus || null, key: a.askStatus || null })),
    funds: {
      cost: money(n.costSummary?.financialVersionCostSummaries),
      benefit: money(n.benefitSummary?.financialVersionBenefitSummaries),
      roi: n.benefitSummary?.returnOnInvestment ?? null,
    },
  };
}

async function gql(site, auth, cloudId, query, variables, name) {
  const res = await fetch(`${site}/gateway/api/graphql`, {
    method: 'POST',
    headers: {
      Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json',
      'X-ExperimentalApi': 'Mercury', 'X-Query-Context': `ari:cloud:platform::site/${cloudId}`,
    },
    body: JSON.stringify({ query, operationName: name, variables }),
  });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { throw new Error(`Focus returned HTTP ${res.status}: ${text.slice(0, 200)}`); }
  if (!res.ok && !body.data) throw new Error(`Focus returned HTTP ${res.status}: ${JSON.stringify(body.errors || body).slice(0, 300)}`);
  return body;
}

resolver.define('getGraph', async ({ context }) => {
  const cloudId = context.cloudId;
  const site = (context.siteUrl || '').replace(/\/$/, '');
  const email = process.env.FOCUS_EMAIL, token = process.env.FOCUS_API_TOKEN;
  if (!site || !cloudId) return { ok: false, reason: 'no-site', message: 'Forge did not pass the site URL or cloud id.' };
  if (!email || !token) return { ok: false, reason: 'no-credentials', site, message: 'FOCUS_EMAIL and FOCUS_API_TOKEN are not set for this environment.' };
  const auth = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
  const nodes = [], warnings = new Set();
  let after = null;
  try {
    for (let page = 0; page < 20; page++) {
      const body = await gql(site, auth, cloudId, AREAS, { cloudId, after }, 'FgFocusAreas');
      (body.errors || []).forEach((e) => warnings.add(String(e.message).slice(0, 160)));
      const conn = body.data?.mercury?.focusAreas;
      if (!conn) throw new Error((body.errors || []).map((e) => e.message).join('; ') || 'No focus areas returned.');
      conn.edges.forEach((e) => { if (e.node && !e.node.archived) nodes.push(normalise(e.node)); });
      if (!conn.pageInfo?.hasNextPage) break;
      after = conn.pageInfo.endCursor;
    }
  } catch (e) {
    return { ok: false, reason: 'read-failed', site, message: String(e.message || e).slice(0, 400) };
  }
  return { ok: true, site, siteName: site.replace(/^https:\/\//, '').replace(/\.atlassian\.net$/, ''),
    fetchedAt: new Date().toISOString(), areas: nodes, warnings: [...warnings].slice(0, 5) };
});

export const handler = resolver.getDefinitions();
