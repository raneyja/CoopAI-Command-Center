# CoopAI product brief for Grok

Dec 14, 2026 · @Jonathan R

This brief tells an agent team what to build: a standalone AI product that lets construction teams connect their project tools, ask questions in plain language, and build dashboards, for one project or a whole portfolio. The team chooses its own technology.

## 1. What CoopAI is

CoopAI is a standalone software product for construction project teams. A customer connects the tools their project already uses (field progress, RFIs and punch lists, schedules, look-ahead planning, commissioning, issues), and CoopAI turns that data into answers and dashboards, for one project or across every project they run.

- **Standalone.** CoopAI is its own product with its own accounts, projects and data store. It is not part of any other vendor's software, including Doxel. Doxel progress data is one source CoopAI ingests, the same way it ingests Procore or P6.
- **Multi-source.** The value is combining sources: progress next to schedule, open RFIs next to the areas they affect, one company's performance across projects.
- **One offering - that includes two solutions:**
  - &#32;An **AI assistant** that answers plain-language questions with evidence, and&#32;
  - **dashboards** of charts and tables the user builds and saves - all data being pulled and blended from the multi-sources.&#32;
- **Two levels.** Every offering works for a single **project** and for the customer's whole **portfolio**.
- **Read-only to source tools.** CoopAI reads customer data; it never writes back to Procore, P6 or any other source.

## 2. Product flow

The product follows one path: **connect, map, ask or build, then zoom out to the portfolio.**

1. **Create a project.** The customer names it and sets its basics (location structure such as buildings, halls, levels and zones; trades; companies on the job).
2. **Connect sources to the project.** Two ways, chosen per tool:
   - **API connection** where the tool offers one and the customer's plan allows it (for example Procore and Autodesk Construction Cloud). The customer signs in to the tool, picks the project, and CoopAI pulls data on a schedule.
   - **File import** for everything else, or as a fallback. The user exports a file (usually CSV or Excel, sometimes XML) from the tool, uploads it to CoopAI, and **maps its columns** to CoopAI's fields. The mapping is saved, so the next export of the same kind imports without remapping.
3. **Review and accept.** CoopAI shows what it understood (record counts, date range, statuses, unmapped values such as a location it doesn't recognize). The user fixes mappings and accepts the import. Accepted data becomes the project's current version for that source; earlier versions are kept as history.
4. **Use the project.** Inside each project, two offerings:
   - **AI assistant**: ask questions in plain language and get answers with evidence links back to the source records. Follow-up questions keep context.
   - **Dashboards**: build charts and tables, either from scratch or by saving an assistant answer as a chart. Dashboards refresh when new data is accepted.
5. **Zoom out to the portfolio.** The portfolio view holds all of a customer's projects and offers the **same two features** across them: an assistant that answers portfolio-wide questions using every project's data, and dashboards that compare projects side by side.
6. **Keep data current.** API sources refresh automatically. File sources are refreshed by uploading a newer export; the newest accepted export becomes current.

Users move freely between project and portfolio. A question asked at the portfolio level can drill into one project, and a project dashboard can be added to a portfolio comparison.

## 3. Who uses it

The main customers are general contractors, owners and specialty contractors on large, complex jobs, with data centers and other mission-critical, MEP-heavy projects as the core market. Most users are busy, often on a phone or between meetings, and not technical. They expect an answer in seconds.

| User | What they care about | Typical moment |
| --- | --- | --- |
| GC project manager | What is open, who owes what, what to chase, what to report to the owner | Weekly OAC meeting prep, owner reports, monthly pay application |
| GC superintendent | What is blocking work this week, by area and trade | Morning huddle, walking a hall or level |
| Project engineer | RFI and punch logs: aging, overdue items, responses owed | Daily log cleanup, chasing responses |
| Trade PM or foreman (MEP) | Their own open items, crew progress, what is holding them up | Before coordination meetings |
| Owner's rep or program manager | Status across projects, risk, schedule, closeout readiness | Portfolio reviews, executive updates |
| Commissioning agent or QA/QC | Issue and punch closure, readiness for testing and turnover | Before commissioning levels and handover |
| Executive (GC or owner) | Which projects are at risk and why | Monthly portfolio review |

Project users mostly live in one project. Owner's reps, program managers and executives mostly live in the portfolio view.

## 4. What they ask

Questions fall into a handful of families. Each family needs certain sources; when a source isn't connected, the assistant says so.

| Family | Example questions | Sources needed |
| --- | --- | --- |
| Open records | "What's still open on COB?" "Any punch left in Hall B?" "Which RFIs have been sitting the longest?" "Anything overdue I should chase?" | Procore RFIs and punch, ACC issues, CxAlloy issues |
| Progress vs plan | "How far along is electrical on Level 2?" "Are we ahead or behind on mechanical?" | Doxel progress, P6 schedule |
| Schedule | "What's on the critical path?" "Which activities slipped since baseline?" "What's blocked by open RFIs?" | P6, plus links to RFIs where they exist |
| Look-ahead and commitments | "What's our PPC this week?" "Who missed commitments the last four weeks?" | Touchplan |
| Commissioning | "Is Level 4 ready for functional testing?" "Which equipment failed tests?" | CxAlloy |
| Company performance | "How is Northline doing across RFIs, punch and progress?" | Any source with a reliable company field, plus a company mapping |
| Portfolio | "Which project has the most overdue RFIs?" "Rank projects by progress vs plan." "Where is risk building?" | The same sources, across projects |

**How people phrase them.** Short and casual ("rfis still open hall b lvl 2??"), with shorthand and typos, implied scope ("right now", "this week", no project named), judgment words ("how bad", "are we close to closeout"), rankings and limits ("top 5", "oldest"), mixed requests ("open RFIs and anything blocking the schedule") and follow-ups that depend on the last answer ("what about Level 3", "same for Alpha").

**Out of scope (answer honestly that it isn't available):** drawings and documents, safety incidents, payments and billing (unless a finance source is added), submittals (unless connected), anything that would change data in a source tool.

## 5. What a good answer looks like

A good answer gives the user what they asked for in the first line and proves it.

- **Lead with the answer**: the number, list or ranking requested.
- **One scope line**: project or portfolio, area, status definition and the "as of" date of the data.
- **Short lists**: about 10 rows at most, most useful first, with the fields the user needs (number, title, location, due date, days open, company).
- **Bold the key figures.**
- **Evidence**: every figure links to the source records behind it.
- **Honest gaps**: anything that can't be established gets one plain sentence saying what is missing. No walls of caveats.
- **Partial answers**: answer every supported part of a mixed question; never refuse the whole question because one part is unsupported.
- **One focused follow-up question** only when the choice changes the answer, in its own short paragraph.
- **No internal terms**: no field names, IDs of internal objects or system jargon.

Example:

> **4 RFIs are open on COB** (status Open, as of the Feb 3 export).
>
> 1. RFI 112, Cable tray conflict at grid C4, Hall B Level 2, due Jan 28 (**overdue**)
> 2. RFI 118, Generator pad elevation, CUP, due Feb 6
> 3. ...
>
> Responsible company isn't in the imported data for 1 of these.

Any answer can be saved as a chart or table on a dashboard, copied, or shared.

## 6. Dashboards

Dashboards let users keep and share the views they check every week, built from the same governed data the assistant uses.

- **Two ways to build.** Save any assistant answer as a chart or table, or build one from scratch by picking a measure, a breakdown and filters (for example open punch by trade, filtered to Hall B).
- **Chart types.** Number tiles (KPIs), bar and stacked bar, line over time, tables, and progress-vs-plan comparisons. Keep the set small and well made rather than offering every chart type.
- **Project dashboards** show one project. **Portfolio dashboards** compare projects side by side (for example overdue RFIs by project, progress vs plan by project, PPC trend by project).
- **Live data.** Charts refresh when new data is accepted. Each chart shows the "as of" date of its data and links to the underlying records.
- **Same definitions everywhere.** A chart and an assistant answer for the same question must always show the same number, because both use the same metric definitions (section 13).
- **Edit, save, share.** Users can rename, rearrange, filter and delete charts; share a dashboard with teammates who have access to the project; and export a snapshot (PDF or image) for meetings.
- **Permissions apply.** A viewer only sees data from projects and sources they are allowed to see, even on a shared dashboard.

## 7. Product surface

CoopAI is a web application, usable on desktop and phone browsers.

- **Organizations.** Each customer is an organization (a GC, an owner or a specialty contractor). Data never crosses between organizations.
- **Users and sign-in.** Users belong to an organization and sign in securely. Invite by email; single sign-on can come later.
- **Roles.**
  - *Admin*: manages users, projects and source connections.
  - *Project member*: uses the assistant and dashboards on projects they are assigned to; can import files if allowed.
  - *Viewer*: reads dashboards and asks questions; cannot change connections or mappings.
  - *Portfolio user*: sees the portfolio view across the projects they can access.
- **Projects.** Each project has its own sources, mappings, location structure, trades, companies, assistant history and dashboards.
- **Portfolio.** Built from the projects a user can access; nothing is copied. Portfolio answers and dashboards only include projects the user is allowed to see.
- **Navigation.** Portfolio home → project list → project (Assistant, Dashboards, Sources, Settings). Assistant and Dashboards also exist at portfolio level.
- **History.** Users can see and reopen past assistant conversations and saved answers.
- **Audit.** Every import, mapping change, connection and data access is logged with who and when.

## 8. Data sources

Six sources at launch. Support **file import for all of them first**; add API connections where the tool offers one, starting with Procore and Autodesk. Verify every column name and API field against a genuine customer export or the vendor's current documentation before relying on it, because column names, date formats and available fields vary by tool version, customer configuration and the columns a user chose to export.

| Source | What it contributes | Connection | Key fields | Known quirks |
| --- | --- | --- | --- | --- |
| **Doxel** | Installed progress measured from site scans: quantities installed vs total by trade, category, floor and zone, over time | File import (progress history CSV). Confirm whether an API is available | Report date, trade, category, floor, zone, installed qty, total qty, unit, % complete, planned % | Rollup and detail rows are not additive; units differ by category, so percentages can't simply be averaged; each capture is a dated snapshot |
| **Procore** | RFIs and punch items (later: submittals, observations, daily logs) | API (OAuth, REST) and CSV export | Number, subject/title, status, location, trade or cost code, responsible contractor or assignee, ball in court, created, due and closed dates | Punch statuses (Draft, Initiated, Work Required, Ready for Review, Not Accepted, Ready to Close, Closed) are not literally "Open"; display numbers aren't stable IDs; exports often lack an export date; users pick which columns to export |
| **Primavera P6** | Schedule: activities, WBS, planned and actual dates, float, critical path, baseline | File import (XML or XER). API possible through the customer's P6 server, customer-dependent | Activity ID, name, WBS, status, planned/actual start and finish, total float, % complete | Baseline is a separate project that must be joined by activity ID; "finish" is not automatically a forecast |
| **Touchplan** | Look-ahead plans, commitments (tickets) and weekly PPC | API and CSV export | Ticket, plan, location, role/company, planned and actual dates, status, weekly PPC | PPC is often reported per area, not per project; week-ending is a reporting period, not an observation date |
| **CxAlloy** | Commissioning: equipment, issues, checklists, tests and test attempts | API and account CSV export | Equipment tag and type, issue status, priority, discipline, asset, created, due and closed dates, test attempts | Attempts and their lines are separate datasets; "asset" can mean equipment, system or space |
| **Autodesk Construction Cloud (ACC)** | Issues (and RFIs where customers use ACC Build) | API (Autodesk Platform Services) and XLSX export | ID, title, status, type/subtype, location, assigned company, created and due dates | Report exports can be capped or filtered; issue type is not the same as trade |

Later candidates: submittals, daily logs, inspections, safety, cost and pay applications. None are in scope for launch.

## 9. Guiding principles for ingestion

The assistant and dashboards are only as good as the data underneath. These rules apply to every source and both connection methods.

1. **One data model, many sources.** Every source lands in a common model (records, statuses, dates, locations, trades, companies, schedule activities, progress observations). The assistant and dashboards only ever read that model, never raw files.
2. **Two doors, same result.** An API pull and a file import of the same data must produce identical records.
3. **Saved, versioned mappings.** Column-to-field mappings are saved per source and project and versioned. A new export of the same kind imports without remapping; a changed export (new or renamed columns) is flagged for review, never silently guessed.
4. **Keep every field the tool provides.** Don't throw away columns the model doesn't use yet (for example responsible company or cost code). Keep the original row with each record so evidence can show exactly what the source said.
5. **The latest accepted export is the truth.** Each import becomes a new version. Current answers use the newest accepted version; older versions are history only and never override it.
6. **Record the as-of date.** Every import stores when the data was exported or pulled. Age, overdue and "days open" are measured from that date. If it's unknown, ask the user at import, or mark those measures not established.
7. **Normalize at import, once.** Convert dates to one stored format using the source's declared format (month/day/year vs day/month/year is set per source, never guessed value by value). Values that don't parse become unknown, with the original text kept.
8. **Status meanings are mapped, not hard-coded.** Each source's statuses map to open, closed or draft through a reviewed mapping with sensible defaults (for example Procore punch: anything other than Closed or Draft is open).
9. **Never guess.** Missing, impossible or conflicting values stay unknown and are reported as such. No inferred dates, no invented links.
10. **Validate and reject clearly.** A file missing a required column is rejected with a message naming the column. A bad file never produces a partial import.
11. **Permissions travel with the data.** Every record knows its organization, project and source, and every read checks the user's access.
12. **No demo-specific logic.** Nothing in the product may depend on a particular sample project, record, name or value. Everything is driven by mappings and rules.

## 10. Cross-source joins

Combining sources is CoopAI's main value, and also its main risk. Every tool names locations, trades and companies its own way, so joins go through **reviewed crosswalks** owned by each project, never through text matching at answer time.

| Join key | How it's built | Trust |
| --- | --- | --- |
| **Location** (building, hall, level, zone) | A project location tree; each source's location values are mapped to nodes during onboarding and reviewed by the user | Reliable once reviewed. Unmapped values stay "location not established" |
| **Trade** | A project trade list; each source's trade, discipline or cost code is mapped to it | Reliable once reviewed. ACC issue type and CxAlloy discipline need explicit mapping; never assume they equal trade |
| **Company** | A project company list; each source's company, assignee or responsible contractor is mapped to it | Reliable once reviewed. Person names are not companies |
| **Schedule activity** | Explicit links only (for example an activity ID in an RFI field, or a mapping the user reviews) | Most tools don't export these links. Without one, say the link isn't available; never infer from text |
| **Equipment** | Equipment tags across CxAlloy and other tools, through a reviewed equipment list | Tags alone are not proof of identity; require review |
| **Project** | Each connection is bound to one CoopAI project at setup | Required for every source; the portfolio relies on it |

Rules:

- A join that isn't backed by a reviewed mapping produces "not established", not a guess.
- Portfolio comparisons only compare like with like: the same measure, the same definitions, and overlapping periods. If two projects measure differently, say so rather than ranking them.
- Mappings are versioned. Changing one shows the user which answers and dashboards it affects.

## 11. Customer onboarding of sources

A customer admin should be able to connect a new project's sources in under an hour without help, and the product should make mistakes visible before they reach an answer.

1. **Set up the project.** Name, the location tree (buildings, halls, levels, zones), the trade list and the company list. Offer to pull these from the first connected source and let the user edit.
2. **Choose a connection per source.** API if available (sign in to the tool, pick the matching project) or file import (instructions per tool showing exactly which export to run and which columns to include).
3. **Map fields** (file imports). Auto-suggest mappings from column names; the user confirms. Declare the date format and the export date. Save the mapping for next time.
4. **Map values.** Map the source's statuses to open/closed/draft, and its locations, trades and companies to the project's lists. Show unmapped values with counts so the user can fix the big ones first.
5. **Preview and accept.** Show record counts, date range, status mix and anything unknown. Clear, specific errors for bad files. Nothing reaches answers until accepted.
6. **Refresh.** APIs refresh on a schedule. For files, remind users when data is getting stale and make re-upload one step with the saved mapping.
7. **Health view.** Per project: each source, its connection method, last refresh, as-of date, record counts, and unmapped values. The assistant uses this to explain gaps ("Touchplan data is 3 weeks old").

Design onboarding for the messy real world: partial exports, renamed columns, custom statuses, multiple date formats, duplicated rows and projects with several buildings.

## 12. Answer architecture

**The AI decides what to look up and how to say it; code computes every number and checks it.** This is the recommended design. It keeps the flexibility of a language model for messy questions without letting it invent figures.

1. **Governed metric layer.** One set of named, tested measures over the common data model (open RFIs, overdue punch, progress vs plan, PPC and so on), each with filters for project, location, trade, company, status and period. Dashboards and the assistant both use it, so they always agree.
2. **Query tools.** The model calls a small set of tools on that layer: list records, count and group, rank, compare over time, compare projects, describe available data. Each tool enforces the user's permissions and returns values with record IDs and the data's as-of date.
3. **The model plans and writes.** Given the question, conversation history and a description of the available measures and data, the model chooses tool calls (several if needed), then writes the answer from the tool results only.
4. **Verification before display.** Code checks the drafted answer:
   - every number and record in the text matches a tool result exactly;
   - the scope of each tool call matches the question (status, project, area, trade, period, ranking and limits); "open" was not turned into "all statuses", "top 5" was not dropped;
   - anything unsupported is stated as not available. Failures go back to the model once to fix; if still wrong, show only the verified parts plus a plain statement of what couldn't be established.
5. **Display.** The answer, evidence links to source records, and an option to save it as a chart.

Rules for the design:

- **One route** from question to answer, for both project and portfolio (the portfolio is just a wider scope). No second route, fallback path or keyword shortcut.
- **No rigid parsing of questions in code.** Earlier attempts put strict code between the model and the data, and it rejected most real phrasing. Let the model interpret; let code verify.
- **Partial answers are normal.** Answer what is supported; name what isn't.
- **The model is replaceable.** Keep model calls behind one interface so the provider can change.
- **Measure cost and speed per answer.** Target a few seconds and a small fraction of a cent to a few cents per answer.

**Decompose every question into parts, each with its own filters; answer every part the data supports; state what's missing for the rest; never drop a verified part because another failed.** This is a general rule, not a list of allowed question shapes. When the model doesn't reliably follow an instruction, enforce it with a deterministic check in code after planning, not with more prompt text. See "The special-casing trap" in section 16.

## 13. Business rules and metric definitions

These definitions are decided. Every answer and chart uses them, and an answer states which definition it used when it matters.

| Term | Definition |
| --- | --- |
| Open RFI | Status Open. Draft and Closed are not open. |
| Open punch item | Any status other than Closed or Draft (for example Initiated, Work Required, Ready for Review, Not Accepted). |
| Count with no status mentioned | All statuses, labeled "across all statuses". |
| Overdue | Open and past its due date, as of the data's as-of date. |
| Days open | From creation date to the as-of date, for open items. |
| Oldest | Earliest creation date. |
| Open longer than X days | Days open greater than X, as of the as-of date. |
| Current value | From the newest accepted version of the source. Older versions are history. |
| Progress (% complete) | Installed quantity divided by total quantity for a single trade and category, from the latest capture. Different units are never added together into one percentage unless a reviewed weighting exists. |
| Progress vs plan | Installed % compared with the schedule's planned % for the same scope and date. If no planned % exists, say so. |
| Progress change | Difference between two comparable dated captures of the same scope. One capture means no trend. |
| Schedule slip | Current or forecast finish compared with baseline finish for the same activity. No baseline means not established. |
| Current date | A date means the current date unless another kind is asked for. For a schedule activity, that is the actual date when the work has happened, and the current scheduled date when it has not. The planned date is used only when the file has no current date. |
| Start and finish | For any set of activities, including the whole project, the finish is the latest finish in the set and the start is the earliest start in the set. The file's project finish is used only when no activity has a finish. |
| Same kind of date | Dates compared in one answer are the same kind. |
| Planned and baseline dates | Planned and baseline dates stay available as their own dates. A planned date is not a baseline. |
| Date format | A common date format is read the same way in every date column of every source. A two-digit year is read as 2000 through 2099, following the source's day and month order. |
| Critical path | As reported by the schedule (total float at or below zero, or the schedule's critical flag). Never recomputed. |
| PPC | Percent plan complete as reported by Touchplan for the stated area and week. Don't combine areas without a reported project total. |
| Zero | Stated only for a completed count over the correct population. Otherwise "not established". |

General rules:

- **Missing, ambiguous or conflicting data is "not established"**, with the reason. Never estimate or fill gaps.
- **Ambiguous questions** get the best supported answer, plus one focused question only if the choice would change the answer.
- **Every answer and chart states its as-of date.**

## 14. Trust and safety

Customers act on these answers in owner meetings and with subcontractors. One confidently wrong number costs more trust than ten honest "not available" answers.

- **No invented numbers.** Every figure shown comes from a tool result and is verified before display (section 12).
- **Data isolation.** Organizations never see each other's data. Within an organization, users only see projects and sources they are granted, in answers, dashboards, evidence and exports alike.
- **Permissions on every request**, including portfolio answers and shared dashboards. Revoked access takes effect immediately.
- **Read-only to source tools.** Never write back to Procore, P6 or any other tool.
- **Credentials.** API tokens are stored encrypted, scoped to the minimum access, and never shown, logged or sent to the AI model.
- **What the model sees.** Send the model only the data needed for the question, never credentials or other customers' data. Choose AI providers and settings that don't train on customer data.
- **Audit trail.** Log imports, mapping changes, connections, questions asked and data accessed, with user and time.
- **Evidence.** Every answer links to the records behind it, so users can check it in seconds.
- **Honest failure.** Errors look like errors, missing data looks like missing data, and neither is disguised as a clarifying question.

## 15. Testing and quality

Quality is measured by **realistic questions answered end to end**, starting on day one. Unit tests protect logic; they don't prove the product works.

**Three test assets:**

1. **Sealed scoreboard.** A private set of questions (with rewordings and multi-turn conversations) and their expected answers, computed directly from source data by an independent script, not by the product. Builders never see it. A separate grader agent runs it at phase gates.
2. **Public practice set.** About 50 to 100 questions in the same families, written from customer language, covering unfamiliar wording, both levels (project and portfolio), mixed requests, empty results and unsupported questions. Builders see it and run it after every change.
3. **Grading rubric** (shared openly). A reply passes only if all six dimensions pass:

| Dimension | Pass means |
| --- | --- |
| Routing | Reached the right behavior: answer, partial answer, clarify, unsupported or refuse |
| Meaning | Understood the project, area, trade, company, status, period and format asked for |
| Factual accuracy | Every number and record matches the expected values exactly |
| Completeness | Every part answered or explicitly marked missing; full lists are full |
| Presentation | Leads with the finding; readable names; as-of date once; no caveat walls or internal terms |
| Failure state | Missing data, ambiguity and errors shown honestly and correctly typed |

Grade the first reply only; each rewording counts separately. Also record time to answer and cost.

**Release gate (proposed):** at least 90% of sealed prompts passing overall and 80% in every category, rewordings within 5 points of originals, **zero wrong numbers stated as fact**, zero internal errors shown as clarification.

**Test data.** Build realistic demo projects (at least two, with different import configurations) whose exports look like real customer exports: realistic volumes, export dates, status mixes, locations, companies, several progress captures and several weeks of look-ahead data. Thin demo data hides bugs.

**Keep testing proportionate:** run the practice set after every change; unit-test only changed logic; don't chase invented edge cases. Rare cases answered "not established" are fine.

## 16. Lessons from previous attempts

Two earlier builds failed. The second preserved its foundations well but scored 0 of 30 on its first sealed grade. Avoid these mistakes:

1. **Breadth was tested too late.** Unit tests and two familiar scenarios passed, so it looked healthy. Run realistic questions from the first week.
2. **The rubric was hidden from builders.** They didn't know what a complete answer meant. Share the rubric; keep only the questions and answers sealed.
3. **Rigid code between the model and the data** rejected most real phrasing: 20 of 30 questions died before an answer was written. Let the model interpret; let code verify.
4. **Numbers were checked, but not the question.** A real value for the wrong population (all statuses instead of open) was shown as fact. Verify the query scope, not just the value.
5. **All-or-nothing answers** threw away verified parts when one part failed. Answer what you can.
6. **Foundations were built ahead of need.** A connection list grew from 9 to 37 items before being cut back. Build only what the next question family needs.
7. **Reviewers chased invented edge cases** (reopened items with out-of-order dates, clever ways around guard checks) for days. Rare cases get "not established" and a follow-up note, not more code.
8. **Status words were matched literally.** "Open" was hard-coded, so real punch statuses like Initiated were missed. Map status meanings.
9. **Importers dropped fields customers have,** such as responsible company and baseline dates. Keep every field the tool exports.
10. **Thin demo data** (one open RFI, no export dates) made half the questions unanswerable. Build realistic test projects early.
11. **End-to-end prerequisites were checked late.** The same user, runtime and data must work together from the start.
12. **A human was the router between agents,** which made every decision slow. One coordinating agent should run the work.

### The special-casing trap (the bug AI coding agents keep making)

This was diagnosed and fixed in December 2026 after weeks of looping. **Read this before writing any answer logic.**

**The pattern.** A customer asks a question; it fails. The coding agent makes that exact question pass by adding a rule for that shape of question ("if the user asks for open RFIs plus reopen age, allow a partial answer"). The test passes. The next customer phrases it differently, misses the rule, fails, and the agent adds another rule. Engineers call this **special-casing** (overfitting to the last example); the growing pile of rules is **prompt accretion** or instruction debt; an agent optimizing to make the last test pass is **reward hacking**. Everyday name: whack-a-mole. In the earlier build it produced 24 of 24 on the team's own practice questions and 1 of 14 on the independent test.

**What it looked like in code.** The planner prompt was a long list of exceptions, and three code checks enforced "cover every part of the question or answer nothing": one accepted a partial answer only for a few known kinds of missing piece; one rejected any plan that didn't cover the whole question; one hid every result if any single part couldn't be shown. Deleting the written rules alone changed nothing, because the code checks still blocked general behavior.

**The general rule that fixed it** (for every question, no exceptions list):

1. Break the question into separate parts before any lookup.
2. Give each part only the filters that part asked for. Never copy a filter from one part to another ("Open" on a list must not limit the total count).
3. Run every part the data can answer.
4. For each part it can't answer, return one clear sentence saying what is missing.
5. Never withhold a verified result because a different part failed.
6. Keep the number checks: a wrong or invented number is still rejected.

**When the model doesn't follow an instruction, check it in code, don't re-prompt.** Example: the prompt said "if the user says *the ones*, *which*, *show* or *list*, return the records, not a count", and the model still returned a count. Adding more prompt sentences failed repeatedly. What worked: a deterministic check after the planner and before lookup that corrects the tool choice (a part asking to see records becomes a list call, with the count of that list shown) without mentioning any specific question, status or record type.

**How to work so it doesn't come back:**

- **Investigate before changing.** First ask the coding agent to describe and quote the current behavior (prompt text *and* the code checks that can override it), with no changes. Then decide what to replace.
- **Replace, don't add.** Remove the special cases; never add a new one beside them.
- **Test new wordings, not the fixed one.** Ask the same need three ways, plus one two-part question where only one part is answerable. Don't hand the coding agent a big question bank; that's how special-casing starts again. A handful of fresh questions per change is enough.
- **When a new question fails, name the gate.** Ask which check rejected it and fix that check so this wording and the next both pass. Never add a branch for that question.
- **Decide ambiguous defaults deliberately.** For "just the ones that are Open", choose a product rule (show the records, with their count at the top) instead of letting the model guess.
- **Know the limits you set.** That build allowed at most two lookups per question, so a five-part question broke. Size the limit to real questions, and test three or more parts.

## 17. Agent operating model

The product owner (Jonathan) is not technical and steers mostly from his phone. Agents run the work end to end and contact him only for real decisions.

**Roles** (each a separate agent session):

- **Coordinator**: owns the plan, the status file and every other agent; dispatches work; reports to the owner.
- **Builder**: one change at a time, from a written ticket.
- **Reviewer**: independent; never sees the builder's session; answers PASS or STOP with evidence.
- **Grader**: holds the sealed scoreboard; reports only scores, never questions or answers.
- **Auditor**: one independent audit at the end of each phase.

**Rules:**

- **One source of truth:** a short status file the coordinator keeps current, so any new coordinator can resume.
- **Practice score is the heartbeat.** Run it after every change. Progress means the score went up.
- **Scope lock.** Build only what a failing practice question, a grading failure or a named ticket requires. Ideas go to a follow-up list.
- **Blocker definition**, used word for word by reviewers: a BLOCKER is only (a) the ticket's own done-when not met; (b) a wrong number that could be shown to a user as fact; (c) a user seeing data they're not permitted to see; (d) existing tested behavior broken. Everything else (unclear messages, rare edge cases, nice-to-haves) is a FOLLOW-UP and doesn't block.
- **Three STOPs on a ticket:** split it smaller; never a fourth correction of the same thing.
- **Fail fast:** a reviewer that reproduces a blocker stops and reports.
- **Three fix attempts without the practice score moving:** stop that approach and try another.
- **Close finished agent sessions** immediately; check any session running 20 minutes without a result.
- **Parallel where independent**; batch small related changes under one review.

**No special-casing.** A builder may never add a rule, branch or prompt sentence that targets one question's wording, record type or status. A failed question is fixed by finding which general check rejected it and correcting that check. Reviewers STOP any change that adds an example-specific branch. Before changing answer logic, the builder first quotes the current behavior (prompt and code) so changes replace rules instead of piling on top.

**Contact the owner only for:** a phase grade; a scope change; credentials; spending near a cap; anything irreversible.

**Reports:** phone-sized (under 10 lines, plain language). First line "Needs you:" or "No action needed". Decisions as numbered options with a recommendation; "go" means yes to the recommendation, "stop" means pause.

## 18. Phased roadmap

Each phase delivers one family of questions end to end (import → assistant → dashboard → portfolio) and must pass its gate on the sealed scoreboard before the next starts. Every gate also requires that no earlier category goes down.

| Phase | Delivers | Gate |
| --- | --- | --- |
| 0. Foundations | Organizations, users, roles, projects, portfolio shell; common data model; file import with field and value mapping; realistic demo projects; practice set, rubric, sealed scoreboard and grader | Two demo projects imported through the normal import; practice runner works |
| 1. Open records | Procore RFIs and punch (file and API), ACC and CxAlloy issues; assistant and dashboards for open items, overdue, aging, by location, trade and company; portfolio comparisons | Open records category at target, zero wrong numbers |
| 2. Progress and schedule | Doxel progress, P6 schedule with baseline; progress vs plan, slip, critical path, company progress | Progress and schedule categories at target |
| 3. Look-ahead and commissioning | Touchplan PPC and commitments, CxAlloy readiness and tests; multi-turn follow-ups and genuine clarification | Those categories at target |
| 4. Polish and launch | Real-customer questions added to the sealed set; shadow run with real customer data, revoked access and timeouts; performance and cost targets; onboarding without help | Full release gate met |

Keep phase 0 lean: build only what phase 1 needs, and add each later source in the phase that uses it.

## 19. Non-goals and constraints

**Not in scope for launch:**

- Writing back to any source tool.
- Finance, payments and billing.
- Drawings, documents and BIM model viewing.
- Safety incidents, submittals and daily logs (later candidates).
- Recomputing schedules (critical path is reported, not recalculated).
- Native mobile apps (the web app must work well on phones).

**Constraints:**

- Standalone product, independent of Doxel or any other vendor; ingest their data, never depend on their internal systems.
- Customer data stays isolated per organization and is never used to train AI models.
- Credentials are entered by a person, stored encrypted, and never handled by agents in plain text.
- No product logic tied to demo data.
- AI cost per answer measured and kept low; set targets after the first phase.
- The build team chooses the technology, hosting and AI provider.

## 20. Glossary

| Term | Meaning |
| --- | --- |
| RFI | Request for information: a formal question from the contractor to the design team |
| Punch item | A deficiency to fix before closeout |
| Ball in court | Who must act next on an item |
| Responsible contractor | The company that owns an item |
| Submittal | Product data or shop drawings sent for approval |
| OAC meeting | Weekly owner-architect-contractor meeting |
| GC | General contractor |
| MEP | Mechanical, electrical and plumbing |
| Hall, level, zone | Location hierarchy on data center projects |
| CUP | Central utility plant |
| Trade | A discipline of work: electrical, mechanical, plumbing, fire protection, controls and so on |
| Progress capture | A dated measurement of installed work, for example from a site scan |
| Installed % | Installed quantity divided by total quantity |
| Baseline | The approved original schedule that later dates are compared against |
| Float | How long an activity can slip without delaying the project |
| Critical path | The chain of activities with no float that sets the finish date |
| Look-ahead | A short-term (usually 3 to 6 week) plan of upcoming work |
| PPC | Percent plan complete: share of weekly commitments completed as planned |
| Commissioning (Cx) | Testing that installed systems work as designed |
| Cx levels | Commissioning stages, from factory testing (L1) to integrated systems testing (L5) |
| Closeout | Finishing punch, documentation and turnover at the end of a job |
| Export date (as-of date) | When the source data was exported or pulled; ages and overdue are measured from it |
| Crosswalk | A reviewed mapping between a source's values and CoopAI's project lists |
| Not established | The answer when data is missing, ambiguous or conflicting |
