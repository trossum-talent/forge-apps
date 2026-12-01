// Jira reads and writes for the Master Plan screen.
//
// Every plan item in Focus has a twin work item in one Jira project (PROJECT below). The twin carries the same
// start and end date, the focus area id in the issue property `planFocusArea`, and the "Blocks"
// links that the screen draws as red lines, because Focus has no dependency between focus areas.
// Focus owns the dates; this app is the only writer of both copies.
//
// The app reaches Jira the way it reaches Focus: declared egress to the site with the same Basic
// credential. That keeps the manifest free of write scopes, and means a write is made in the name
// of the account behind FOCUS_EMAIL, not of the planner. Fine for a prototype, not for production.
import { config } from './focus';

// Change these to match your site: the planning project, the issue property, and the Start date field.
export const PROJECT = 'PLAN';
export const PROPERTY = 'planFocusArea';
const START_FIELD = 'customfield_10015';

const jira = async (method, path, body) => {
  const { site, auth } = config();
  const res = await fetch(`${site}${path}`, {
    method,
    headers: { Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Jira ${method} ${path} returned ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};

/**
 * The twins and the dependencies between them.
 *
 * @returns { twins: Map<focusAreaId, { key, url, start, end }>, dependencies: [{ from, to, fromKey, toKey }] }
 *          where `from` blocks `to`, both focus area ids
 */
export const readTwins = async () => {
  const { site } = config();
  const issues = [];
  let nextPageToken;
  for (let guard = 0; guard < 20; guard += 1) {
    const page = await jira('POST', '/rest/api/3/search/jql', {
      jql: `project = ${PROJECT}`,
      maxResults: 100,
      fields: [START_FIELD, 'duedate', 'issuelinks'],
      properties: [PROPERTY],
      nextPageToken,
    });
    issues.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
    if (!nextPageToken) break;
  }

  const twins = new Map();
  const areaOfKey = new Map();
  for (const i of issues) {
    const id = i.properties?.[PROPERTY]?.id;
    if (!id) continue;
    twins.set(id, { key: i.key, url: `${site}/browse/${i.key}`, start: i.fields[START_FIELD] || null, end: i.fields.duedate || null });
    areaOfKey.set(i.key, id);
  }

  const dependencies = [];
  for (const i of issues) {
    const from = areaOfKey.get(i.key);
    if (!from) continue;
    for (const l of i.fields.issuelinks || []) {
      // on the blocker, a Blocks link shows the blocked item as outwardIssue
      const to = l.type?.name === 'Blocks' && l.outwardIssue ? areaOfKey.get(l.outwardIssue.key) : null;
      if (to) dependencies.push({ from, to, fromKey: i.key, toKey: l.outwardIssue.key });
    }
  }
  return { twins, dependencies };
};

/** New start and due date on a twin. Dates are 'YYYY-MM-DD'. */
export const writeTwinDates = (key, start, end) =>
  jira('PUT', `/rest/api/3/issue/${key}`, { fields: { [START_FIELD]: start || null, duedate: end || null } });
