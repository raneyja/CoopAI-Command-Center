# Build architecture

This is how the product in `docs/product-brief.md` gets built. Page layouts and the color palette are in `docs/product-screens.pdf` and `docs/answer-design-guide.pdf`. How coding agents work is in `AGENTS.md`.

A prototype was published before these screens were locked. It is not the product and it is not the starting code. Do not import it, copy it, or restyle it. This build is published to a new link. The old address stays as it is. Product code in this repo starts fresh. The first product slice is the shell.

## Shape

```mermaid
flowchart LR
  door[CSV Excel or a later API pull] --> rows[One row table]
  rows --> columns[Confirmed column map]
  lists[Location tree trades companies] --> crosswalk[Values mapped onto the project]
  columns --> crosswalk
  crosswalk --> version[Version at an export date]
  version --> model[Common model]
  model --> metrics[Metrics for the projects this person can open]
  metrics --> plan[Model plans the parts]
  plan --> write[Model writes from the results]
  write --> verify[Code checks the numbers and the scope]
  verify --> answer[Answer card]
  metrics --> charts[Dashboards]
```

Imports write versions. Questions and dashboards only read metrics. A project question passes one project in. A portfolio question passes every project that person can open. Both use the same route.

## Shell

Dark sidebar on every page: Portfolio, the current project, Assistant, Dashboards, Sources, Settings, and recent questions. Phone width drops the sidebar. Each table row becomes a card that keeps the bar, the pill, and the source dots.

Sign-in is CoopAI's own account. The sign-in page offers a password, Google when those credentials are configured, and an emailed one-time link. Forgot password sends an emailed link that expires, and saving a new password ends the other sessions. There is no public sign-up. A person who is not invited, or who is suspended or revoked, gets the same refusal. Restoring a suspended person needs a fresh sign-in. After an invite is accepted, the person can set a password, connect Google, or skip. A signed-in person can set or change a password from Account.

Each project, dashboard, answer, chat, recent question, source file, and evidence row belongs to one customer. A person belongs to one customer. A person on one customer cannot open another customer's project, answer, dashboard, or evidence. Existing projects sit on the CoopAI test customer. A signed-in person who is not on a customer cannot see those projects and cannot create a project.

Jonathan is the first operator. Operators manage customers, subscriptions, seats, people, and invites from the team site. The customer app has no operator screens or actions. Only Jonathan adds or removes operators. An operator manages the company account. An operator who is not on that customer cannot open that customer's project, answer, dashboard, chat, or evidence. A new customer starts empty.

An invite is sent from welcome@coopai.space. The subject is the inviter name, then invited you to, then the company. The letter greets the invited person, names who invited them, names the invited email, and has an Accept invite button. A plain copy of the letter still carries the accept link. The link lasts 7 days. Opening the link does not accept it. A brand-new person presses Accept invite once and lands signed in. Anyone who already has a CoopAI identity signs in first, then accepts. A signed-in person whose email does not match can switch accounts and return to the same invite. Resend sends a new link and the old link stops working. The stored token is hashed, so an admin, the team site, a log, or a server response cannot show the raw token. An email that already holds a seat on another customer cannot be invited. A revoked person can be invited again. After any other sign-in, a pending invite opens instead of the invite-only page. A signed-in person who is not on a customer and has no pending invite sees that CoopAI is invite only. People already on the CoopAI test customer still open the demo. The return path after email, Google, password, or switching accounts stays on this site.

On a new customer the roles are Admin and Standard user. Admin is for the whole customer. A standard user sees only the projects an admin assigns, and cannot open Sources or Settings. Project Settings does not offer Member or Viewer. People are invited and assigned on the People screen. The CoopAI test customer uses the same two roles. A dashboard stays with the person who saved it. Limiting which datasets a person can see waits until a second tool is connected. Portfolio is not a separate role.

## Location tree

A project chooses its own tree, and it can be shorter than Building, Hall, Level, Zone. Hall B Level 2 belongs to Hall B. A place like the central utility plant can sit beside the halls with no level under it. A file value is matched onto a node. Empty levels are not required.

Locations stay inside their project. Companies and trades roll up across the portfolio by the mapped name.

## Import

CSV, Excel, P6 XER, and P6 XML become the same row table. A later API pull uses that same matcher.

The project lists are the standard. Each dataset maps columns onto CoopAI fields, then values onto the tree, the trades, and the companies. A saved map replays. A new or renamed column stops for review. A missing required column rejects the whole file.

Status becomes open, closed, draft, or unknown. An RFI is open only when the file says Open. Punch is open unless it is Closed or Draft. The raw status is kept.

A person’s name is not a company. Ball in court stays its own field: who must act next. An ACC issue type and a CxAlloy discipline become a trade only when someone confirms that.

Identical rows with the same source key collapse. Rows that share a key and disagree stay unknown on the conflicting fields, and the review shows them. A capped or one-trade file must be confirmed and labeled. The original row is kept, including columns the first questions do not use.

Accepting a version makes it current. If its export date is older than the current one, the review says so before accept. Trend charts order versions by export date. The same dataset and the same export date replace that point. A dataset whose latest export is more than 21 days old is marked old.

Changing a mapping applies to the current version and to future imports. Older versions keep the mapping they were accepted with. The product lists the charts that will change.

The visible RFI number is the key inside a file. It is not a stable Procore API id. Leave room for a real id when an API arrives.

## What one row means

| Source | One row | When |
| --- | --- | --- |
| Procore RFIs and punch | One RFI or one punch item | First build |
| ACC issues | One issue. Excel. Issue type is not a trade. | First build |
| CxAlloy issues | One issue. Tests and attempts are a later dataset. | Issues in the first build |
| Doxel progress | One capture, one trade, one category, one place. Rollup rows are stored apart from detail and are never added to them. | Progress phase |
| P6 | One activity. Baseline is a second file joined on activity id. Critical path is read from the file. | Built |
| Touchplan | One commitment, or one reported percent plan complete for an area and week. Do not sum areas unless Touchplan reported a project total. | Look-ahead phase |

A percent is installed divided by total for that single grain. Percents are not averaged across units.

## Answer card

The customer sees a question, a finding, one visual, a callout only for one real record, and one gap sentence. Where a count, a ranking, or a trend came from is one line above the finding: the file and the export date. The assistant does not suggest a next question.

Code picks the visual from the shape of the question. A ranked table is for where or which is worst. A record list is for “show me.” A horizontal bar is one measure across categories. A line needs three dated points of the same measure. One snapshot says there is no trend yet. Counts are numbers. An inline bar is only a 0 to 100 percent from one source.

A missing source is one plain sentence. The verified part stays on screen. There is no empty chart.

The stage board is `docs/progress.md`. Update it when a step changes.

## Build order

1. Shell and project tree.
2. Members by role.
3. Three-step import, history, and data quality, for Procore RFIs, Procore punch, ACC issues, and CxAlloy issues.
4. Answer card and evidence.
5. Dashboard library and portfolio comparison.

Live API pulls, Doxel, P6, and Touchplan wait for their question family. The common model has a place for their grain now, so those phases do not grow a second importer.
