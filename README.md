# Forge apps

Atlassian Forge apps for Jira and Focus, published as working examples. Each folder is a separate
Forge app with its own README.

All data in this repository is fictional sample data. No app here contains customer data, real site
URLs, account IDs or app IDs; run `forge register` to create your own app before you deploy.

| App | Product | What it does |
|---|---|---|
| [Portfolio Impact Studio](impact-studio/) | Jira (global page, Custom UI) | Finds dependency conflicts and team overloads, simulates options and records a decision |
| [Focus graph](focus-graph/) | Jira (global page, Custom UI) + Focus | Draws the Focus hierarchy as a node canvas, with ideas apart from work and linked to the work that delivers them |
| [Master Plan](master-plan/) | Jira (global page, Custom UI) + Focus | Plans Focus focus areas and team allocations in person days on a timeline, checks envelopes, capacity and Jira dependencies, and syncs moves back |

More apps will follow.

## Requirements

- Node.js 22 or later
- [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) (`npm install -g @forge/cli`)
- An Atlassian Cloud site where you can install apps

## License

MIT. See [LICENSE](LICENSE).
