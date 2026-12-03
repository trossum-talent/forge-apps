# Focus graph

A Forge app for Jira that draws the **Focus** hierarchy of the site it is installed on as a node canvas,
in the style of a Teamwork Graph explorer. Click a focus area to open its sub-focus areas, then open its
goals, work, ideas, funds, asks and risks from the pills on its card. It reads only and writes nothing.

It runs as a **Jira global page** (Apps menu) built with Custom UI. The page also opens on its own in any
browser, with sample data.

> **Sample data is fictional.** Without a live read the app shows *Acme Outdoor*, an invented outdoor gear
> retailer with 5 priorities, 13 themes and 27 initiatives. Every name, number and date is made up.

![An idea linked to the work item that delivers it](docs/ideas-and-work.jpg)

## What it does

| Feature | What you see |
|---|---|
| **Hierarchy** | Strategy > Priority > Theme > Initiative / Project, with health, status and owner on each card. Selecting a focus area closes the branches around it, so the path stays readable. |
| **Ideas apart from work** | *Work* holds delivery work (Jira work items and projects). *Ideas* holds Jira Product Discovery ideas, with their own statuses (Parking lot, Discovery, Ready for delivery, Delivery, Done). |
| **Idea to work links** | An idea in delivery is linked to the work items that deliver it. When both are on the canvas an *is delivered by* edge joins them; the popover and the detail panel list the links. "Show ideas with work" puts both on the canvas at once. |
| **Funds and ROI** | Cost and benefit items per focus area, monthly or yearly, with ROI over 2026 to 2028. The *Funds on/off* button (key M) hides all money, for audiences that should not see it. |
| **Object types** | The *Objects* tab lists the Teamwork Graph object types by product. Click a type to hide it; *Reveal all types* expands the graph until every type is on the canvas. |
| **Relationships** | Edge tooltips say whether a relationship name is documented in the Teamwork Graph reference, illustrative, or a Focus API link (dashed). |

Keys: `F` fit, `H` home, `R` reset, `L` re-run layout, `T` theme, `M` funds, `/` search.

## Run it

### Preview in a browser (no Atlassian site needed)

Open `page/index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8765 --directory page
```

Then open http://localhost:8765.

### Deploy to your Jira site

You need the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) and a
Jira Cloud site with Focus where you can install apps.

1. In `manifest.yml`, replace `https://your-site.atlassian.net` with your site.
2. Run:

```bash
npm install
forge register        # creates your own app and writes its id into manifest.yml
npm run build         # writes static/build, which the manifest serves
forge deploy
forge install         # choose Jira and your site
```

3. Focus needs a fallback account: set an Atlassian account email and classic API token as encrypted
   variables, then deploy again (variables take effect on the next deploy). Each command prompts for the
   value with hidden input; don't put the token on the command line:

```bash
forge variables set --encrypt FOCUS_EMAIL
forge variables set --encrypt FOCUS_API_TOKEN
forge deploy
```

The first time someone opens the page, Forge asks them to **Allow access** once.

Then open **Apps → Focus graph** in Jira. The header shows *Live* with the number of focus areas read, or
*Sample data* when the read fails (hover it for the reason).

`manifest.yml` ships with the placeholder `ari:cloud:ecosystem::app/<your-app-id>`; `forge register`
replaces it.

## Live data

The resolver (`src/index.js`) reads as the logged-in user first, with Forge's own credentials:

- **Jira** (linked ideas, work items, issue links) goes through `api.asUser().requestJira` with the
  `read:jira-work` scope, so each person sees what they can see in Jira.
- **Focus** is tried with `api.asUser().requestGraph`, but Forge has no Focus scope yet: the gateway answers
  403 `InsufficientOAuthScopes`, and `forge lint` rejects the public `read:focus-areas:focus` scope. The
  resolver then reads Focus through the site's GraphQL gateway with Basic auth from the two variables. That is
  a demo route, not a supported contract, and everyone who opens the app sees Focus as that account does.

`forge logs` shows which credentials each part used (`focus areas read as token`, `jira read as user`).

| On the card | Live source |
|---|---|
| Tree, level, health, status, owner | `focusAreas` |
| Goals | `linkedGoals`, with goal state |
| Asks | `mercuryAsks`, with ask status |
| Ideas and Work | `mercury_normalizedWork.linkedWorkByFocusAreas`, the list behind a focus area's Work tab in Focus. Jira Product Discovery items (or type Idea) are Ideas, the rest is Work |
| Idea to work links | Jira issue links, read through the site's Jira Focus Areas field (custom type `focus-areas`, id differs per site) |
| ROI | Focus's own `benefitSummary.returnOnInvestment` (a percentage, rolled up from sub-focus areas); the page's (benefit − cost) / cost only when Focus gives none |
| Risks, funds items | sample only: not readable through this route |

The token must be a **classic** API token (Create API token, not the scoped kind) for an account that can see
Focus on the site; a scoped token gets HTTP 401 from the gateway. If the read fails, the header shows
*Sample data* with the reason, and `forge logs` shows each read (`[focus-graph] …`), including per focus area
counts.

Each site needs its own `external.fetch.backend` entry in the manifest.

## Project layout

```
manifest.yml          jira:globalPage, one resolver function, read:jira-work, egress to your site
page/index.html       the whole page: styles, markup, sample data and canvas code
src/index.js          resolver: reads the site's focus areas, goals, asks and funds totals
src/bridge-entry.js   runs the live read, routes external links through the Forge router, then loads the page
build.sh              moves the inline script to app.js (Custom UI blocks inline scripts) and bundles the bridge
```

## License

MIT. See [LICENSE](../LICENSE).
