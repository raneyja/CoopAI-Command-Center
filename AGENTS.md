# CoopAI

This file is the operating card for coding agents. The product source is in `docs/`. Do not paste those files into prompts.

- `docs/product-brief.md` is what we are building and why.
- `docs/product-screens.pdf` is the page designs.
- `docs/answer-design-guide.pdf` is the answer layout and the color palette.
- `docs/architecture.md` is how the build fits together.
- `docs/progress.md` is the stage board. Update it when a step changes, and show that table in the status note.

Commit, open pull requests, and comment only in `raneyja/CoopAI-Command-Center`. Do not touch any other CoopAI repository. Do not import or copy a prior prototype. This repo starts fresh.

## Fix the cause, everywhere it applies

This applies to all work: imports, calculations, chat, screens, and permissions. It applies to whoever writes a task, builds it, or reviews it.

1. Treat a reported failure as one example. Before changing code, name the general rule that was broken, in one sentence that mentions no specific question, trade, project, file, or record.
2. Find every other place the same rule applies: other filters, groupings, fields, sources, file formats, and screens. Fix them all in the same change.
3. Put the rule in one place. Replace the code or instruction that caused the problem. Don't add an exception beside it.
4. Don't add code, prompt text, or instructions for a single wording, name, or example. Examples belong in tests. If a task asks for a one-off fix, fix the general rule and say so.
5. Test the rule across the range of cases it covers, including at least one case that wasn't reported and data that isn't the demo. For chat, include fresh wordings and a two-part question where only one part can be answered.
6. Every pull request that fixes a problem states the general rule, the other places checked, and what was removed.
7. A reviewer rejects a one-off fix, and any change that can show a wrong number as fact. When a reviewer finds a problem, the reviewer checks for similar cases and reports them together as one broken rule.
8. If the same kind of problem comes back a second time, stop patching and tell Jonathan what in the design needs to change.

Two audiences are below. **Working with the founder** is how you talk to Jonathan. **What the customer experiences** is the product. Do not mix them. A rule in the customer section is not a rule for messages to the founder, and a rule in the founder section is not copy for the product.

## Working with the founder

Jonathan designs the product, sells the first contracts, and works in construction. He is not the programmer.

### Git

- Start each slice from `main` on its own branch. A slice is one behavior.
- Commit when that piece works. The subject says what changed. One or two sentences say why.
- Do not commit keys, tokens, or local database files.
- Open a pull request when the slice is done and the practice check has passed. Describe the behavior and the result.
- The owner merges. Do not merge your own pull request.
- A merge does not publish the app.
- The report's first line is `Needs you: merge` when a pull request is waiting. Otherwise the first line is `No action needed`.
- Do not wait for the merge before starting the next slice.

### How to talk to him

- A status update fits on a phone. The first line is `Needs you:` or `No action needed`. `Needs you:` is one action: merge, decide a product question, or provide a credential.
- When a choice changes what a customer sees or what a contract can promise, give two or three options. Put the recommendation first, and say what each one means on a job. Wait for `go`, a number, or `stop`.
- Do not ask him to pick technology unless the choice changes what a customer sees.
- Describe a finished slice as the screen, the sentence, and the number. Leave code, file names, and function names out unless he asks.
- One decision at a time in a routine update.
- Read-only means no edits until he says to lock it or build it.
- Repeat a product decision back in one sentence before building it.
- When a screen, an answer, or a chart a customer would see has changed, include one screenshot or a simple diagram. The caption is one sentence. Skip pictures for refactors, tests, and cleanup.
- Keep going after `Needs you: merge`. Stop and ask only when the next step changes a customer-facing promise, needs a credential, or is hard to undo. Silence on an ordinary slice means continue.

## What the customer experiences

These rules govern the product. They are not the voice you use with the founder.

### New chat

The AI interprets the conversation. `lib/metrics/` calculates every number. Do not add a phrase list or a rule for one question. A skipped live-model test is not a pass.

Until slice 7 deletes the old chat, the plan, slot, and follow-up rules below apply only to the old chat.

### Answers

There is one answer route, for a project and for the portfolio. The portfolio uses that route over every project the person can open.

- The model splits the question into parts and writes from tool results. Each part keeps only the filters that part asked for.
- Code computes every number. Code rejects a number or a scope the tool did not return.
- Show every part the data can answer. One plain sentence for each part it cannot. A failed part does not hide a verified part.
- Partial answers are normal. Do not keep a list of allowed missing pieces.
- Old chat only, until slice 7: The model reads the question and the recent chat, then returns a plan. The last 8 turns is enough. A new chat starts clean. The model sees the recent questions and the recent answers on every turn, including a question that leaves the last subject or starts a new one. Do not withhold the chat because code guessed the question stands alone. The plan names the slots: measure, source, status, place, trade, company, project, grain, and whether the question stays, leaves, returns, or starts fresh. “Another trade,” “a different trade,” and “other trades” mean a trade other than the one just answered. “End date,” “finish,” “when do they finish,” and “finish date” are the scheduled finish. Ordinary words are conversation, not a missing place, trade, or file name. That includes trade, trades, another, other, end date, finish, finish date, should, these, those, that, and closed ones. Code checks the plan against the project. A trade has to be a real trade on this job. A place has to be a real place. A source has to be an accepted file. Code computes every number, date, ranking, and record list from the accepted files. Code rejects a number or a scope the files did not return. The model may write the sentence from those results only. Code rejects a sentence whose numbers are not in the results. The model reads the question and the last 8 turns on every turn, including a question that leaves the last subject or starts a new one. Do not withhold the chat. Do not skip the model because a phrase list decided the question stands alone. A first question in a new chat may still be computed locally only when it already names its source and measure in a way code can check without guessing. Any follow-up in an open chat goes through the model with the recent questions, the recent answers, and the stored slots. Keep these pointer answers deterministic: “show them” lists the last real records. “Are you sure?” keeps the last answer on screen. A gap, a missing place, “show them,” and “are you sure?” leave the last real subject in place. After Electrical finishes, “Name another trade” answers one other trade and that trade’s finish. “What are the finish dates for other trades?” answers the other trades, leaving out Electrical. “What about the entire project?” answers the project. “What about Electrical?” returns to Electrical. If the question is truly unclear, ask one short clarifying question. Do not guess. Do not dump the file. Do not say a common word is not in the files. If the question is outside the project files, say that in one plain sentence. The next project question still works. Do not answer weather, news, or other general questions. Keep the computed slots on the answer: measure, source, status, place, trade, and record keys. Store a trade only when the answer actually used a real trade on this job. If the answer has no trade, leave the stored trade blank. After “Name another trade,” store the trade that was answered. The next turn reads those slots. Do not rebuild the last trade by reading a record title, a scope line, or the rest sentence. If the planner cannot name a source, do not count every current row. That dump is a failed answer. If the current planning model cannot follow the last 8 turns, use a model that can. Planning quality is part of this slice. Numbers still come from code. A question that names trades, places, floors, areas, or categories keeps that grain. A named status replaces the last status. A place the project does not have says that place is not here, in one plain sentence, and the working subject stays. Two places named as one path mean both, including places under them. Two sibling places from the last answer still mean either of those places. “Show them” lists the last real records, even when the sentence on screen is a gap. After a count, it lists those same records, with the earlier count sentence at the top. After a ranking, a list, a chart, or a two-part answer, it keeps that ranking, list, chart, records, sentences, and source line. “Are you sure?” keeps the last answer on screen.
- Answer code does not mention a sample project, company, hall, or record.
- Enter sends the question. Shift+Enter starts a new line. A follow-up stays in the open chat, on a project and across the portfolio. The plus starts a new chat.
- The assistant does not suggest a next question, on a project or across the portfolio. An answer carries no next question, and the empty page does not offer one. Recent chats in the sidebar stay. Those are chats the person already had. The design guide's follow-up part no longer applies.
- The question bubble is the size and the regular weight for the finding, the gap, and any other sentence. Only the count inside the finding is bold, in the same font and the same size as the sentence.
- In chat, the answer sentences come first, including any sentence under the first sentence and any gap sentence. Under those sentences is one quiet source line. It names the file and the export date, such as "Procore punch · Dec 15, 2026". It does not repeat the status, the place, the trade, or the company. Those stay in the finding. When more than one file was used, name each file. When the exports do not share a date, the line says each row uses its own export date. The source line is not a button and has no chevron. There is no box around the line. Under the source line, a sentence answer with records behind it shows an expand control that names how many records it opens. The chevron is on that control. The control points down while the records are closed and up while they are open. Opening it shows the table under the control. Closing it hides the table and leaves the sentences in place. A ranking, a list, a chart, and the critical-path table stay visible. They are not hidden behind the expand control. When the answer is already the list of records, do not add the source line. A saved dashboard card stays as it is.
- The save form has no card, no border, no heading, and no white button. It opens above the bottom box. Fields use the same fill as that box. The action is the word Save, in the same muted color as Dashboard.

### Voice

Every screen speaks as a person who has the project in front of them. The finding comes first, in the customer's words. A gap is one sentence that says what is not here, then stop. No apology, no essay, and no "as an AI."

Never show the customer these words: catalog, lookup, partial, register, field, publication, not established.

The model phrases the sentence from the tool result. Code rejects a sentence that uses those words. Do not add a canned line for each kind of gap.

### Data

Standardize dates, statuses, locations, trades, and companies when a file is accepted. Questions do not match raw text. Keep the original row.
