# Chat

The AI reads the conversation and calls a few read-only tools. Code calculates every number. The AI writes the answer from those results.

## How a turn runs

- `lib/chat/loop.ts` is the one route for project chat, portfolio chat, and dashboards. Callers pass only the projects the person can open.
- `lib/chat/model.ts` calls the OpenAI Responses API with `store: false`, model `gpt-6.1-terra`, and low reasoning. It uses `OPENAI_API_KEY`. Output items, including reasoning, go back on the next call in the same turn.
- The model gets the last 8 turns with their tool calls and results, the projects' sources and names, and the metric definitions in `lib/chat/prompt.ts`. Earlier calls are recomputed from the current files.
- A turn is capped at 12 tool calls and 60 seconds.
- `lib/chat/tools.ts` wraps each calculation. Errors come back typed so the model can correct a call. Long lists are cut and say how many were left out. The `show` argument picks whether the screen draws a table or chart.
- `lib/chat/check.ts` checks that every number, date, and record key came from a tool result in the conversation, the person's own words, or a name. There are no wording checks. A failure is retried once, then only verified sentences are shown with one plain sentence.
- Failures are logged with their cause under `[chat]`.

## Saved chats and charts

- Saved chats keep each answer and its tool calls. Chats saved before tool calling still open.
- A saved chart stores its tool calls and is recomputed without a model call (`lib/chat/charts.ts`).
- A chart that has only a question goes through the chat once, and the resulting tool calls are kept.

## Calculations

`lib/metrics/` is the one copy.

### Describe a project

Accepted sources, as-of dates, places, trades, companies, progress categories, and which calculations each source supports.

### Records

RFIs, punch, ACC issues, and CxAlloy issues when that file is accepted.

- Count, list, group, and trend
- Filter by one or more sources, status, places, trades, companies, who holds the record, overdue, days open, and due or created date range
- Group by place, a level of the location tree, trade, company, project, source file, status, or who holds the record
- `overdue: true` keeps overdue rows. `overdue: false` keeps rows that are not overdue
- Sort and limit. An unknown sort is an error
- A source is required
- Grouped results report rows with no group value separately
- Include or exclude several values on every filter
- Two sibling places mean either place. Two places that form one path mean both, including places under them
- A place match includes places under it
- An unconfirmed location stays out of a place filter

### Progress

From the latest capture only.

- Installed %, planned %, days ahead or behind
- Filter by trades, places, and categories
- Group by trade, place, floor, zone, category, project, or detail (each reported trade, category, and floor)
- Filter to behind or ahead, sort, limit, and count
- Rollup rows stay apart from detail rows
- Percents are not averaged across units

### Schedule

- Finish date for the project, or for a filtered set of activities
- Group finish by trade, place, a level of the location tree, or project
- Planned start, planned finish, and baseline finish for the same set and groups
- List and count activities
- Filter by trade, place, status, critical path, the at-risk rule, activity ID, and start or finish date range
- Include or exclude several trades or places. “Other trades” is an exclude filter

### Records by key

Reopen the records behind an earlier result. A source is required. The result lists any keys that were not found.

### Arithmetic

Sum, difference, percentage, and days between two dates, over values other calculations returned.

## Calculation rules

Every calculation in `lib/metrics/` follows three rules.

1. Every input the caller passes is applied, or the call returns a typed error with the valid choices. Nothing is ignored and no result is widened. No filter means the field is left out. `true` and `false` are both filters.
2. Every matched row is accounted for. Group counts plus any rows left out equal the total. Rows with no group value are reported separately from the named groups. A limit only shortens what is shown.
3. "No data for this" and "zero" are different results. Zero only comes from a completed count. Progress decides whether data exists before an ahead or behind filter. A missing record key is listed. A key lookup names its source.

## Definitions

These follow `docs/product-brief.md` section 13 and the current code.

| Term | Definition |
| --- | --- |
| Open RFI | Status meaning Open. Draft and Closed are not open. |
| Open punch item | Any status other than Closed or Draft. |
| Open ACC or CxAlloy issue | Status meaning Open, from the reviewed status map. |
| Count with no status | All statuses. |
| Overdue | Open, with a due date before the source as-of date. An open item with no due date is left out of the overdue count. |
| Days open | Creation date to the as-of date, for open items. Greater than X means strictly more than X days. |
| Oldest | Earliest creation date. A blank created date sorts last. |
| Current value | Newest accepted version of the source. Older versions are history, except a trend, which counts each accepted version. |
| Trend | Count of the same filtered records at each accepted export date. Fewer than 3 dates is not a trend. |
| Place | Mapped place, including places under it. Unconfirmed location text does not match. |
| Progress % | Installed quantity divided by total quantity for one trade and category, latest capture. Shown to one decimal. |
| Progress grain | Trade rollup: that trade, category All unless a category is named, floor and zone All. Place rollup: Overall trade unless a trade is named, category All, floor set and zone All for a floor. Project overall: Overall, All, floor and zone All. A rollup that still contains an excluded trade, place, or category is not returned. Excluding a zone also drops the parent floor rollup that contains that zone. If the remaining capture has one matching total, that total is returned. If it does not, the result is a typed error that lists the groupings and categories that do have data. Percents are not averaged. Requested items with no usable row are listed. |
| Planned % | Planned percent on that same capture row. |
| Days ahead or behind | The ahead/behind days on that same capture row. Negative is behind. |
| Progress change | Not calculated. One capture means no trend. |
| Current date | A date means the current date unless another kind is asked for. For a schedule activity, that is the actual date when the work has happened, and the current scheduled date when it has not. The planned date is used only when the file has no current date. XER and XML use that same rule. |
| Planned date | Kept as its own start and finish, for one activity or a set. A planned date is not a baseline. |
| Start and finish | For any set of activities, including the whole project, the finish is the latest current finish in the set and the start is the earliest current start. A grouped result also gives the start and finish of the whole set. The file's project finish is used only when no activity has a finish. |
| Same kind of date | Dates compared in one answer are the same kind. |
| Date format | A common date format is read the same way in every date column of every source. A two-digit year is read as 2000 through 2099, following the source's day and month order. |
| Project finish | The latest current finish among the project's activities. The file's project finish is used only when no activity has a finish. |
| Trade finish | The latest current finish among that trade’s activities. |
| Place finish | The latest current finish among activities in that place. |
| Other trades finish | Each remaining trade’s latest current finish, latest finish first. |
| Critical path | As reported by the schedule: the critical flag, or total float at or below zero on an activity that is not closed or complete. Never recomputed. |
| At-risk activity | Current finish later than baseline finish, or still open and current finish before the schedule data date. When the file has no baseline, the result says the baseline part couldn't be checked. |
| Schedule as-of | The data date on the file, or the export date if the data date is blank. |
| Schedule slip | Not calculated. No baseline file is imported. |
| Zero | Returned only for a completed count. A missing source, unknown name, unsupported filter, or scope with no matching data is an error with the valid choices. |
| Ungrouped | Matched rows with no value for the requested grouping. Group counts plus ungrouped equal the total. |
| Limit | A limit only shortens what is shown. Totals, start, and finish still cover the full set. Every result says how many rows the limit left out. For groups, it says how many groups were left out and how many rows are in them, kept apart from rows with no group value. |

## Known limits

- Record keys are the visible numbers. RFI `1` and punch `1` are different records.
- The answer check confirms a figure exists in the results. It does not confirm the figure is attached to the right subject.
- At-risk uses baseline finish when the activity row has one. A separate baseline file is not imported.
- A schedule imported before current dates were stored must be imported again. Until then, schedule questions say so. The shared demo project needs this.
- Asking for two sources together is an error when one is not accepted. The model can ask again for the one that is.
- Progress change, PPC, commissioning, and baseline slip are not in the files.
- When a stored record has a blank report date, filling dates from the raw text can copy the created date into it.
- Punch Date Notified and Date Resolved, ACC Start date and Updated on, and Doxel start time and end time are not read as dates.

## Demo files for tests

`tests/load-demo.ts` builds the demo project through the normal import. Progress, punch, and RFIs live in `tests/fixtures/demo/`. ACC and the P6 schedule stay in `tests/fixtures/`. The loader does not read the Project store.
