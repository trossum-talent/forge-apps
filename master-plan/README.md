# Master Plan

A Forge app for Jira that turns **Focus** into an integrated master plan in **person days**. It shows the
focus area hierarchy as a timeline grid with each team's allocation under the item it works on, checks every
level against the one below it, measures team load against capacity, and draws the Jira *Blocks* links between
plan items. Planners drag bars to move work by whole months; nothing is written until they sync.

It runs as a **Jira global page** (Apps menu) with three pages, built with Custom UI and React. The screen
also runs on its own in a browser, with sample data.

> **Sample data is fictional.** Without a live read the app shows *Acme Parcel*, an invented parcel delivery
> company with 5 programmes, 4 teams and the *Route Planner 2.0* programme broken down into themes, phases
> and iterations. Every name, number and date is made up.

![The master plan grid with team rows, an envelope overrun and a broken dependency](docs/master-plan.jpg)

## What it does

| Page | What you see |
|---|---|
| **Master Plan** | Programme > Theme > Phase > Iteration rows on a two-year timeline, each with its team rows. *PD* is the item's own number, *Sum below* compares it with the items under it: *Over by*, *Equal*, or a plain sum where no envelope is typed yet. Connectors show Jira *Blocks* links, grey when in order and red when the blocker ends after the blocked item starts. |
| **Capacity** | Per team: people, capacity a month, capacity available a year after run and maintain, load for the year and a state (within capacity, tight, over capacity). |
| **Conflicts** | Raised by rule: *Envelope* (items below exceed an item's own number), *Team load* (load above available capacity), *Small team* (a team of five or fewer planned on its own), *Dependency* (a broken Blocks link) and *Date drift* (Focus and the Jira twin disagree on dates). |

Moving work on the Master Plan page:

- Drag a plan item to move it by whole months. Everything below it and everything it blocks, down the chain,
  follows. Drag a team bar to move only that team's months.
- Click a bar to open the item in Jira (or Focus), a connector or the chain count for the dependency details.
- **Sync to Focus and Jira** writes the moves in small batches: item dates to Focus and to the Jira twin, team
  months to the team's draft plan in Focus. What fails stays on screen as a move not yet synced.

## Run it

### Preview in a browser (no Atlassian site needed)

```bash
npm install
npm run dev
```

Then open http://localhost:3000. On `localhost` the app always uses the sample data, and *Sync* writes nothing.
Add `?page=capacity` or `?page=conflicts` to open the other pages.

### Test the model

```bash
npm test
```

### Deploy to your Jira site

You need the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) and a Jira Cloud
site with Focus where you can install apps.

1. In `manifest.yml`, replace `https://your-site.atlassian.net` with your site.
2. In `src/jira.js`, set `PROJECT` to the key of your planning project, and `START_FIELD` to your site's
   *Start date* field if it is not `customfield_10015`.
3. Run:

```bash
npm install
forge register        # creates your own app and writes its id into manifest.yml
npm run build         # writes static/plan/build, which the manifest serves
forge deploy
forge install         # choose Jira and your site
```

4. Set the account and site as Forge variables, then deploy again (variables take effect on the next deploy):

```bash
forge variables set --encrypt FOCUS_EMAIL you@example.com
forge variables set --encrypt FOCUS_API_TOKEN <api-token>
forge variables set FOCUS_SITE_URL https://your-site.atlassian.net
forge variables set FOCUS_CLOUD_ID <your-cloud-id>
forge deploy
```

Then open **Apps → Master Plan** in Jira.

`manifest.yml` ships with the placeholder `ari:cloud:ecosystem::app/<your-app-id>`; `forge register`
replaces it.

## Live data

The resolver (`src/index.js`) reads Focus through the site's GraphQL gateway, and Jira through its REST API,
with Basic auth from the variables. Forge has no Focus scope, so this is a demo route, not a supported
contract: the internal Focus operations can change without notice, and every read and write is made as the
account behind `FOCUS_EMAIL`, not as the planner.

| On the screen | Live source |
|---|---|
| Plan items, levels, dates | Focus focus areas; the level is the focus area type name |
| Teams and their size | Focus organisations of type *Team*, with their membership count |
| Team months | The team's plans in Focus: per fiscal year the draft, else the baseline |
| Run and maintain | A focus area named *Run and maintain*; it comes off each team's capacity |
| Twins and dependencies | Jira work items in `PROJECT` that carry the focus area id in the issue property `planFocusArea`, and their *Blocks* links |

Conversion: 1 person a month = 20 person days (`PD_PER_PERSON_MONTH` in `src/model.mjs`), the same for every
month, so a plan never moves because February is short.

## Project layout

```
manifest.yml              jira:globalPage with three pages, one resolver function, egress to your site
src/index.js              resolver: getPlan reads and computes, syncChanges writes the moves
src/focus.js              Focus reads and writes through the GraphQL gateway
src/jira.js               Jira twins and Blocks links through the REST API
src/model.mjs             the calculation: tree, envelopes, capacity, conflicts, moving in time
static/plan/src/App.jsx   the screen: grid, timeline, drag to move, dependency panel, capacity and conflicts pages
static/plan/src/sample.js Acme Parcel sample data, built with the same model
test/model.test.mjs       tests for the model
```

## License

MIT. See [LICENSE](../LICENSE).
