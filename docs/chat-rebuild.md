# Chat rebuild

This is the cleanup list and the calculation list for replacing the chat. Slice 1 separates the calculations. Customers still see the old chat. PR #73 stays in place.

The new chat, when it arrives, has the AI read the conversation and call a few read-only tools. Code calculates every number. The AI writes the answer from those results.

## Slice board

| Slice | Work |
| --- | --- |
| 1 | Cleanup list and separate calculations. This slice. |
| 2 | Trial chat, tested with the real AI. |
| 3 | Independent grading on hidden questions. |
| 4 | Jonathan tries the new chat. |
| 5 | Project chat switches over. |
| 6 | Dashboards and saved chats switch over. |
| 7 | Second project, portfolio, and removal of the old chat. |

## Keep, replace, or delete

### Old chat files

| Part | Decision | Slice |
| --- | --- | --- |
| `lib/answer-model.ts` `answerFor`, `plansFor`, `PLAN_PROMPT`, `WRITE_PROMPT`, model call, plan parse, `checkPlan`, slot attach | Replace. The new chat reads the conversation and calls tools. | 2 trial, 5 project chat, 7 delete |
| `lib/answer-model.ts` first-question local path, `firstComplete`, `computeOwn` | Delete. A first question goes through the same route. | 5 to 7 |
| `lib/answer.ts` `Plan`, `PlanAsk`, `PlanMeasure`, `PlanGrain`, `PlanTurn` | Replace with tool arguments. | 2 to 7 |
| `lib/answer.ts` `Answer`, `AnswerSlots`, `ListRow`, `RankRow` | Keep the screen types through the switch. `AnswerSlots` is old-chat state and goes when the old chat goes. | Keep through 6, delete slots in 7 |
| `lib/answer.ts` `answerFromPlans`, `run`, `compose`, `finding`, sentence builders, `sentenceOk` | Replace. Calculations now live in `lib/metrics/`. Sentence writing moves to the new chat. | 2 to 7 |
| `lib/answer.ts` phrase lists: `isListFollowUp`, `namesNewScope`, `followUpAnswer`, `plansFromQuestion`, `planFromQuestion`, `ordinaryWord`, `holdsEarlier`, `keepAskedSources`, `usesLocalAnswer` | Delete. No phrase list. | 5 to 7 |
| `lib/progress-answer.ts` phrase and clause readers: `asksProgress`, `asksFinish`, `asksUnavailable`, `splitClauses`, `clauseKind`, `needsPlanner`, `readAsk` | Delete. The AI interprets the question. | 5 to 7 |
| `lib/progress-answer.ts` `measureAnswer`, `localAnswer`, progress, finish, critical path, at-risk cards | Replace. Calculations now live in `lib/metrics/`. Cards stay with the old chat until the switch. | 2 to 7 |
| `lib/chat-context.ts` recent turns, last real answer | Keep the idea of the last 8 turns. Replace slot storage with the last tool results. | 2, 5, 7 |
| `lib/chat-context.ts` `unmatchedPlace`, `namedPlaces`, `namedTrade`, `realTrade`, `realPlace`, `realCompany`, `realProject` | Replace. Name checks live with the metrics errors. | 2, 7 |

### Callers of `answerFor`

| Caller | Decision | Slice |
| --- | --- | --- |
| `app/ask-actions.ts` `continueChat` | Replace the answer call. Keep chat write, image note, and permission checks. | 5 project, 7 portfolio |
| `app/page.tsx` portfolio assistant | Replace. | 7 |
| `app/projects/[id]/assistant/page.tsx` | Replace. | 5 |
| `app/projects/[id]/dashboards/[dashboardId]/page.tsx` | Replace. A saved chart stores a question today and re-asks it with no chat. | 6 |
| `app/dashboards/[id]/page.tsx` portfolio dashboard | Replace. | 6 |

### Shared answer types and saved state

| Part | Decision | Slice |
| --- | --- | --- |
| `components/AnswerCard.tsx` | Keep the screen. It reads `Answer`. | Keep |
| `components/DashboardBoard.tsx` | Keep the screen. | Keep |
| `lib/store.ts` saved chats store the question and the `Answer` object | Keep saved chats. After the switch, also store the tool calls that produced the answer. | 6 |
| `lib/store.ts` `SavedChart` stores `title` and `question` | Replace the refresh path so a chart calls the same metrics, not the old planner. | 6 |
| Project `questions` recent list | Keep. Those are chats the person already had. | Keep |
| Dashboard pages that call `answerFor` with the saved question and no chat | Replace in slice 6. | 6 |

### Old chat tests

| Part | Decision | Slice |
| --- | --- | --- |
| `tests/answer.test.ts`, `tests/answer-order.test.ts`, `tests/dogfood-repair.test.ts`, `tests/doxel.test.ts`, `tests/p6.test.ts`, `tests/customer-wall.test.ts`, `tests/dashboards.test.ts` | Keep while the old chat is live. They check old answers. | Keep through 6, delete or rewrite in 7 |
| `tests/chat-context.test.ts`, `tests/conversation-slots.test.ts` | Keep while the old chat is live. Live-model cases skip when the key is absent. A skipped live test is not a pass. | Keep through 6, delete in 7 |
| `tests/metrics.test.ts`, `tests/metrics-rules.test.ts`, `tests/metrics-imports.test.ts`, `tests/load-demo.ts` | Keep. These are the calculation checks. | Keep |

### Conflicting lines

| Place | Conflict | Slice |
| --- | --- | --- |
| `AGENTS.md` long Answers bullet: plan form, slots, stay/leave/return, ordinary words, “show them”, “are you sure?”, first local question | Those rules apply only to the old chat until slice 7 deletes them. | Marked in slice 1, delete in 7 |
| `AGENTS.md` “Changing answer behavior”: quote the prompt and the code checks | After the new chat exists, quote the tools and the checks. | 2 onward |
| `docs/product-brief.md` section 5: one focused follow-up question | The screen rules already say the assistant does not suggest a next question. | Leave the brief until a product edit |
| `docs/product-brief.md` section 12: model plans, code computes, one route, no fallback | Still the target. The current code does not do this. | 2 to 7 |
| `docs/product-brief.md` section 13: “not established” | Customer voice still bans that phrase. The gap stays one plain sentence. | Keep the voice rule |

## Calculations the old chat can do today

These must still work at the switch. `lib/metrics/` is the one copy.

### Describe a project

Accepted sources, as-of dates, places, trades, companies, progress categories, and which calculations each source supports.

### Records

RFIs, punch, ACC issues, and CxAlloy issues when that file is accepted.

- Count, list, group, and trend
- Filter by one or more sources, status, places, trades, companies, overdue, and days open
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
- Group by trade, place, floor, zone, category, or project
- Filter to behind or ahead, sort, limit, and count
- Rollup rows stay apart from detail rows
- Percents are not averaged across units

### Schedule

- Finish date for the project, or for a filtered set of activities
- Group finish by trade or place
- List and count activities
- Filter by trade, place, status, critical path, and the at-risk rule
- Include or exclude several trades or places. “Other trades” is an exclude filter

### Records by key

Reopen the records behind an earlier result. A source is required. The result lists any keys that were not found.

## Calculation rules

Every calculation in `lib/metrics/` follows three rules.

1. Every input the caller passes is applied, or the call returns a typed error with the valid choices. Nothing is ignored and no result is widened. No filter means the field is left out. `true` and `false` are both filters.
2. Every matched row is accounted for. Group counts plus any rows left out equal the total. Rows with no group value are reported separately from the named groups. A limit only shortens what is shown.
3. "No data for this" and "zero" are different results. Zero only comes from a completed count. Progress decides whether data exists before an ahead or behind filter. A missing record key is listed. A key lookup names its source.

The old chat still calls these calculations through one adapter, so a customer sees the same results. In that adapter, `overdue: false` means no filter.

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
| Planned date | Kept as its own start and finish. A planned date is not a baseline. |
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

## Looks wrong, kept as today

These stay as the current result. They are listed so the switch does not hide them.

- Record keys are the visible numbers. RFI `1` and punch `1` are different records.
- Punch open on Floor 1 and Floor 3 is 5, while open punch on the whole job is 9. Some punch rows are not on those floors.
- At-risk uses baseline finish when the activity row has one. A separate baseline file is not imported. When the file has no baseline, the metrics result says the baseline part couldn't be checked. The old chat still answers from the current finish and the data date.
- A schedule imported before current dates were stored must be imported again. Until then, schedule questions say to import the schedule again. Dates already imported from kept raw text, such as a two-digit due date, are filled in when the records are read.
- A schedule that must be imported again says so. It is not answered as zero activities, and it does not add that the schedule is missing.
- The old chat still turns a metrics error into an empty old answer, so a customer sees the old sentence. The new chat should show the typed error instead of widening the result.
- Asking for ACC and CxAlloy together is an error when CxAlloy is not accepted. The old chat still answers from ACC alone, because that is the current result.
- Company ranking, progress change, PPC, commissioning, and baseline slip are still not in the files.

## Demo files for tests

`tests/load-demo.ts` builds the demo project through the normal import. Progress, punch, and RFIs live in `tests/fixtures/demo/`. ACC and the P6 schedule stay in `tests/fixtures/`. The loader does not read the Project store.

## Importer dates and numbers checked

These are the other date and number fields the importers read, checked for a wrong column or a dropped common format.

- Due, created, closed, and report dates on RFIs, punch, ACC issues, and progress now keep a two-digit year.
- Progress quantities, percents, and days ahead or behind now read a thousands comma and a trailing percent sign.
- File-name dates now read a two-digit year in the declared day and month order.
- Excel date cells were already stored as a full date.
- Punch Date Notified and Date Resolved, ACC Start date and Updated on, and Doxel start time and end time are not read as dates today. They stay unused until a later source rule needs them.
- A schedule imported before this change stored planned dates as the activity dates and did not keep the original P6 date fields, so that schedule has to be imported again.

## Follow-up from the date and limit review

These are smaller than a blocker. They stay for a later change.

- The old chat does not yet say how many rows or groups a limit left out. The metrics results already carry those counts.
- Dates compared in one answer are the same kind. That rule is written down. At-risk still compares the current finish with the baseline finish when the activity row has a baseline, because that is the kept at-risk rule.
- When a stored record has a blank report date, filling dates from the raw text can copy the created date into the report date. Progress is the only calculation that reads the report date.
- The shared demo project still needs its schedule imported again before live finish answers match the current dates. Tests import the demo fresh.
- If a finish or risk clause falls through to the old gap card, that card still says the schedule is not in the files. The finish, critical, risk, and count paths already say to import the schedule again.
