import Resolver from '@forge/resolver';
import api, { assumeTrustedRoute, NeedsAuthenticationError } from '@forge/api';

/* Reads go as the logged-in user first (Forge adds the credentials, no stored token, the user's own permissions).
   If Focus or Jira refuses that, the resolver falls back to FOCUS_EMAIL + FOCUS_API_TOKEN over egress. */
const AS_USER = 'forge-as-user';
const needsConsent = (e) => e instanceof NeedsAuthenticationError || e?.name === 'NeedsAuthenticationError';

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
    id: uuid(n.id), ari: n.id, name: n.name, url: n.url || null,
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

/* Linked Jira items. Focus lists only a count, but every issue linked to a focus area carries the
   focus area's ARI in the site's Jira "Focus Areas" field (custom type …:focus-areas, id differs per site).
   One JQL search returns them all; issues in product_discovery projects are JPD ideas, the rest is work.
   Issue links between an idea and a work item are kept so the page can draw "is delivered by". */
async function jira(site, auth, path, body) {
  const init = {
    method: body ? 'POST' : 'GET',
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  };
  const res = auth === AS_USER
    ? await api.asUser().requestJira(assumeTrustedRoute(path), init)
    : await fetch(`${site}${path}`, { ...init, headers: { ...init.headers, Authorization: auth } });
  if (!res.ok) throw new Error(`Jira ${path} returned HTTP ${res.status}`);
  return res.json();
}

const STATUS_CAT = { new: 'n', indeterminate: 'b', done: 'g' };

async function readLinkedIssues(site, auth) {
  const fields = await jira(site, auth, '/rest/api/3/field');
  const fid = (fields.find((f) => String(f.schema?.custom || '').endsWith(':focus-areas')) || {}).id;
  if (!fid) return { byArea: null, note: 'This site has no Jira Focus Areas field.' };
  const byArea = {};
  let token, total = 0, capped = false;
  for (let page = 0; page < 20; page++) {
    const d = await jira(site, auth, '/rest/api/3/search/jql', {
      jql: `cf[${fid.replace('customfield_', '')}] is not EMPTY ORDER BY key`, maxResults: 100,
      fields: ['summary', 'issuetype', 'project', 'status', 'issuelinks', fid], ...(token ? { nextPageToken: token } : {}),
    });
    (d.issues || []).forEach((i) => {
      const f = i.fields || {};
      const item = {
        key: i.key, name: f.summary || i.key, url: `${site}/browse/${i.key}`,
        kind: f.project?.projectTypeKey === 'product_discovery' ? 'idea' : 'work',
        issueType: f.issuetype?.name || null, status: f.status?.name || null,
        statusKey: STATUS_CAT[f.status?.statusCategory?.key] || 'n',
        links: (f.issuelinks || []).map((l) => (l.outwardIssue || l.inwardIssue || {}).key).filter(Boolean),
      };
      (f[fid] || []).forEach((v) => { const id = uuid(v?.id || v); if (id) (byArea[id] = byArea[id] || []).push(item); });
      total++;
    });
    if (d.isLast || !d.nextPageToken) break;
    token = d.nextPageToken;
    if (page === 19) capped = true;
  }
  console.log('[focus-graph] linked issues', fid, `${total} issues`, `${Object.keys(byArea).length} focus areas`);
  return { byArea, note: capped ? `Linked Jira items capped at ${total}.` : null };
}

/* Linked work as Focus lists it (the "Work" tab of a focus area): mercury_normalizedWork.linkedWorkByFocusAreas.
   Items are a union: MercuryNormalizedWork, or MercuryRestrictedWork when the token's account cannot see the item. */
const LINKED = `query FgLinkedWork($ids: [ID!]!, $after: String) {
  mercury_normalizedWork @optIn(to: "Mercury") {
    linkedWorkByFocusAreas(focusAreaIds: $ids, first: 50, after: $after) {
      pageInfo { hasNextPage endCursor }
      edges { node { __typename
        ... on MercuryNormalizedWork { id connectedFocusArea workId depth mercuryProjectName mercuryProjectUrl mercuryProjectKey
          mercuryProjectProviderName mercuryApplicationName
          mercuryOriginalProjectStatus { ... on JiraStatus { name statusCategory { key } } }
          mercuryProjectType { ... on JiraIssueType { name hierarchy { level } } } }
        ... on MercuryRestrictedWork { id connectedFocusArea workErrorType } } } } } }`;

async function readFocusWork(site, auth, cloudId, areaIds) {
  const byArea = {}; let restricted = 0, total = 0;
  for (let i = 0; i < areaIds.length; i += 20) {
    const ids = areaIds.slice(i, i + 20);
    let after = null;
    for (let page = 0; page < 20; page++) {
      const body = await gql(site, auth, cloudId, LINKED, { ids, after }, 'FgLinkedWork');
      const conn = body.data?.mercury_normalizedWork?.linkedWorkByFocusAreas;
      if (!conn) throw new Error((body.errors || []).map((e) => e.message).join('; ').slice(0, 300) || 'No linked work returned.');
      conn.edges.forEach(({ node: w }) => {
        if (!w) return;
        const area = uuid(w.connectedFocusArea);
        if (w.__typename !== 'MercuryNormalizedWork') { restricted++; return; }
        const typeName = w.mercuryProjectType?.name || null;
        const app = `${w.mercuryApplicationName || ''} ${w.mercuryProjectProviderName || ''}`.toLowerCase();
        const st = w.mercuryOriginalProjectStatus;
        (byArea[area] = byArea[area] || []).push({
          key: w.mercuryProjectKey || null, name: w.mercuryProjectName || w.mercuryProjectKey || 'Work item',
          url: w.mercuryProjectUrl || (w.mercuryProjectKey ? `${site}/browse/${w.mercuryProjectKey}` : null),
          kind: app.includes('discovery') || typeName === 'Idea' ? 'idea' : 'work',
          issueType: typeName, status: st?.name || null, statusKey: STATUS_CAT[st?.statusCategory?.key] || 'n', links: [],
        });
        total++;
      });
      if (!conn.pageInfo?.hasNextPage) break;
      after = conn.pageInfo.endCursor;
    }
  }
  console.log('[focus-graph] focus linked work', `${total} items`, `${restricted} restricted`);
  return { byArea, restricted };
}

async function gql(site, auth, cloudId, query, variables, name) {
  const extra = { 'X-ExperimentalApi': 'Mercury', 'X-Query-Context': `ari:cloud:platform::site/${cloudId}` };
  const res = auth === AS_USER
    ? await api.asUser().requestGraph(query, variables, extra)
    : await fetch(`${site}/gateway/api/graphql`, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json', ...extra },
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
  console.log('[focus-graph] getGraph', site, cloudId, `email set: ${!!process.env.FOCUS_EMAIL}`, `token set: ${!!process.env.FOCUS_API_TOKEN}`);
  if (!site || !cloudId) return { ok: false, reason: 'no-site', message: 'Forge did not pass the site URL or cloud id.' };
  const basic = email && token ? `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}` : null;
  const warnings = new Set();

  async function readAreas(auth) {
    const nodes = [];
    let after = null;
    for (let page = 0; page < 20; page++) {
      const body = await gql(site, auth, cloudId, AREAS, { cloudId, after }, 'FgFocusAreas');
      (body.errors || []).forEach((e) => warnings.add(String(e.message).slice(0, 160)));
      const conn = body.data?.mercury?.focusAreas;
      if (!conn) {
        // Error metadata only (no Focus content), so a refusal can be told apart from a bad query.
        const meta = (body.errors || []).map((e) => ({ m: String(e.message).slice(0, 80), path: e.path, ext: e.extensions && { statusCode: e.extensions.statusCode, classification: e.extensions.classification, errorType: e.extensions.errorType, requiredScopes: e.extensions.requiredScopes } }));
        console.error('[focus-graph] focus errors', auth === AS_USER ? 'as user' : 'as token', JSON.stringify(meta).slice(0, 700));
        throw new Error((body.errors || []).map((e) => e.message).join('; ') || 'No focus areas returned.');
      }
      conn.edges.forEach((e) => { if (e.node && !e.node.archived) nodes.push(normalise(e.node)); });
      if (!conn.pageInfo?.hasNextPage) break;
      after = conn.pageInfo.endCursor;
    }
    return nodes;
  }

  let auth = AS_USER, nodes;
  try {
    nodes = await readAreas(AS_USER);
  } catch (e) {
    if (needsConsent(e)) throw e; // Forge shows the "Allow access" prompt to the user.
    console.error('[focus-graph] read as user failed', String(e.message || e).slice(0, 300));
    if (!basic) return { ok: false, reason: 'read-failed', site, message: `Reading as you failed (${String(e.message || e).slice(0, 200)}) and no fallback token is set.` };
    auth = basic;
    try { nodes = await readAreas(basic); }
    catch (e2) {
      console.error('[focus-graph] read failed', site, String(e2.message || e2).slice(0, 400));
      return { ok: false, reason: 'read-failed', site, message: String(e2.message || e2).slice(0, 400) };
    }
  }
  const readAs = auth === AS_USER ? 'user' : 'token';
  console.log('[focus-graph] focus areas read as', readAs);
  try {
    // Focus's own list first; the Jira Focus Areas field adds issue links and any item Focus did not return.
    let focus = null, jiraRead = null;
    try { focus = await readFocusWork(site, auth, cloudId, nodes.map((n) => n.ari)); }
    catch (e) { console.error('[focus-graph] focus linked work failed', String(e.message || e).slice(0, 300)); warnings.add(`Focus work list: ${String(e.message || e).slice(0, 120)}`); }
    try { jiraRead = await readLinkedIssues(site, AS_USER); console.log('[focus-graph] jira read as user'); }
    catch (e) {
      if (needsConsent(e)) throw e;
      console.error('[focus-graph] jira as user failed', String(e.message || e).slice(0, 200));
      if (basic) {
        try { jiraRead = await readLinkedIssues(site, basic); console.log('[focus-graph] jira read as token'); }
        catch (e2) { console.error('[focus-graph] linked issues failed', String(e2.message || e2).slice(0, 300)); }
      }
    }
    if (jiraRead?.note) warnings.add(jiraRead.note);
    if (focus?.restricted) warnings.add(`${focus.restricted} linked items are not visible to the app's account.`);
    const jira = jiraRead?.byArea;
    if (focus || jira) nodes.forEach((n) => {
      const list = [...(focus?.byArea[n.id] || [])];
      const byKey = Object.fromEntries(list.filter((i) => i.key).map((i) => [i.key, i]));
      (jira?.[n.id] || []).forEach((j) => { if (byKey[j.key]) byKey[j.key].links = j.links; else list.push(j); });
      n.ideas = list.filter((i) => i.kind === 'idea');
      n.work = list.filter((i) => i.kind === 'work');
    });
  } catch (e) {
    console.error('[focus-graph] ideas and work failed', String(e.message || e).slice(0, 300));
    warnings.add(`Ideas and work not listed: ${String(e.message || e).slice(0, 120)}`);
  }
  nodes.forEach((n) =>
    console.log('[focus-graph] area', n.name, `focus count ${n.workCount}`, `ideas ${n.ideas?.length ?? '-'}`, `work ${n.work?.length ?? '-'}`,
    `roi ${JSON.stringify(n.funds.roi)}`, `cost ${JSON.stringify(n.funds.cost)}`, `benefit ${JSON.stringify(n.funds.benefit)}`));
  console.log('[focus-graph] read ok', site, `as ${readAs}`, `${nodes.length} focus areas`, [...warnings].slice(0, 5));
  if (!nodes.length) return { ok: false, reason: 'no-focus-areas', site,
    message: `The read worked but returned no active focus areas.${warnings.size ? ' Warnings: ' + [...warnings].slice(0, 3).join('; ') : ''}` };
  return { ok: true, site, siteName: site.replace(/^https:\/\//, '').replace(/\.atlassian\.net$/, ''),
    fetchedAt: new Date().toISOString(), readAs, areas: nodes, warnings: [...warnings].slice(0, 5) };
});

export const handler = resolver.getDefinitions();
