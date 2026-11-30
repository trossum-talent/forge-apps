# Portfolio Impact Studio

A Forge app for Jira that helps a portfolio office find next period's biggest delivery problems,
simulate options without touching the baseline, collect stakeholder feedback and record a decision at
the right governance level.

It runs as a **Jira global page** (Apps menu) built with Custom UI, and the same code runs as a
standalone preview in any browser.

> **Demo data only.** The app ships with *Acme Insurance*, a fictional portfolio of 7 programs,
> 16 projects and 8 teams. Every name, number and date is invented. The app reads and writes nothing in
> Jira: it needs no scopes, and the "write to Jira" step is a simulation.

![Step 1: key issues ranked by severity](docs/step1-key-issues.jpg)

## What it does

| Step | What you see |
|---|---|
| **1. Report key issues** | Dependency conflicts and team overloads for the next month, quarter or half year, ranked by a transparent severity score (hover the info icon for the calculation), a capacity heatmap and an AI-style summary. |
| **2. Simulate options** | Two to three options per issue (postpone, resequence, reallocate). Each shows its effect on overloads, conflicts, milestones, slip and cost, and the timeline animates the change. "Best trade-off" picks the lowest overall score. |
| **3. Discuss with stakeholders** | The chosen options with feedback from the affected roles, current versus scenario KPIs, and the trade-offs that remain. |
| **4. Agree on next steps** | A decision register with the governance level set by rules (L1 one program, L2 across programs or contingency spend, L3 €100k or more or a board milestone moves), an approval chain, and a simulated write-back. |

![Step 2: simulate options](docs/step2-simulate.jpg)

## Run it

### Preview in a browser (no Atlassian site needed)

```bash
npm install
npm run dev
```

Open http://localhost:3000.

### Deploy to your Jira site

You need the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) and a
Jira Cloud site where you can install apps (a free developer site works).

```bash
npm install
forge register        # creates your own app and writes its id into manifest.yml
npm run build         # writes static/studio/build, which the manifest serves
forge deploy
forge install         # choose Jira and your site
```

Then open **Apps → Dependency and resource management** in Jira.

`manifest.yml` ships with the placeholder `ari:cloud:ecosystem::app/<your-app-id>`; `forge register`
replaces it.

## Project layout

```
manifest.yml        jira:globalPage with one Custom UI resource, no scopes
vite.config.mjs     builds web/ into static/studio/build
web/index.html      page structure and icons
web/styles.css      Atlassian Design System tokens, with hex fallbacks for the standalone preview
web/app.js          data, model, issue rules and UI
```

Inside Jira the page loads the ADS design tokens with `view.theme.enable()` and follows the user's
light or dark theme.

## Bring your own data

All demo data sits in one block at the top of `web/app.js`, from `PROGRAMS` to `OPTIONS`, plus the
`ISSUES` list further down. The engine only needs these shapes:

| Constant | Shape |
|---|---|
| `PROGRAMS` | `{id, name, p}`. `p` picks the colour: `t1`, `t2`, `t3` or `t4`. |
| `TEAMS` | `{id, name, cap, biz}`. `cap` is person-days per month; `biz` is `IT` or `Business`. |
| `PROJECTS` | `{id, name, prog, start, end, fcEnd, status?, ms[], demand[], deps?[]}`. Months count from 0 = Apr 2027. Milestones are `{n, base, fc?, board}`, demand is `{team, rate, from?, to?}` and dependencies are `{on, needBy}`. |
| `OPTIONS` | `{id, issue, kind, label, desc, cost, owner, cross, apply(s), decision, writes[], feedback[]}`. `apply` changes the scenario with `s.shift`, `s.fcEnd`, `s.deliver`, `s.extend`, `s.remove` or `capAdd(s, team, months, pd)`. |
| `ISSUES` | `{id, type, title, short, projects[], teams[], eval(res, h)}`. Build `eval` from `depEval` and `resEval`. |
| `JIRA` | Optional: `{site, keys}` maps a project code to a Jira work item key, so codes become links. |

Keep real customer or company data out of a public fork. Put it in a private repository instead.

## License

MIT. See [LICENSE](../LICENSE).
