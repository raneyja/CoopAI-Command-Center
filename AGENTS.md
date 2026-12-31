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

### Chat

The AI interprets the conversation. `lib/metrics/` calculates every number. Do not add a phrase list or a rule for one question. A skipped live-model test is not a pass.

### Answers

There is one answer route, for a project and for the portfolio. The portfolio uses that route over every project the person can open.

- The model splits the question into parts and writes from tool results. Each part keeps only the filters that part asked for.
- Code computes every number. Code rejects a number, date, or record key the tools did not return.
- Show every part the data can answer. One plain sentence for each part it cannot. A failed part does not hide a verified part.
- Partial answers are normal. Do not keep a list of allowed missing pieces.
- The model reads the question and the last 8 turns, with their tool calls and results, on every turn. A new chat starts clean. Every question goes through the model.
- If a number, date, or record key fails the check, the model retries once. After that, show the verified parts and one plain sentence.
- Answer code does not mention a sample project, company, hall, or record.
- Enter sends the question. Shift+Enter starts a new line. A follow-up stays in the open chat, on a project and across the portfolio. The plus starts a new chat.
- The assistant does not suggest a next question, on a project or across the portfolio. An answer carries no next question, and the empty page does not offer one. Recent chats in the sidebar stay. Those are chats the person already had. The design guide's follow-up part no longer applies.
- The question bubble is the size and the regular weight for the finding, the gap, and any other sentence. Only the count inside the finding is bold, in the same font and the same size as the sentence.
- In chat, the answer sentences come first, including any sentence under the first sentence and any gap sentence. A sentence answer with records behind it shows an expand control that names how many records it opens. The chevron is on that control. The control points down while the records are closed and up while they are open. Opening it shows the table under the control. Closing it hides the table and leaves the sentences in place. A ranking, a list, a chart, and the critical-path table stay visible. They are not hidden behind the expand control. Sources is the last thing on the answer, after the sentences, after the records control, and after any ranking, list, chart, or critical-path table. When the answer used sources, a small muted Sources toggle with a chevron sits closed by default and looks and works like the records toggle. Opening it lists one source per line: a dot, the source name, and its as-of date once, in the same format the tables use. A source with no date shows the name alone. Closing it hides the list. Each answer opens and closes on its own. Answers with no sources show no toggle. The same order appears on project chat, portfolio chat, saved chats, and answers saved to a dashboard.
- The save form has no card, no border, no heading, and no white button. It opens above the bottom box. Fields use the same fill as that box. The action is the word Save, in the same muted color as Dashboard.

### Voice

Every screen speaks as a person who has the project in front of them. The finding comes first, in the customer's words. A gap is one sentence that says what is not here, then stop. No apology, no essay, and no "as an AI."

Never show the customer these words: catalog, lookup, partial, register, field, publication, not established.

The model phrases the sentence from the tool result and is instructed to avoid those words. Code does not check wording. Do not add a canned line for each kind of gap.

### Data

Standardize dates, statuses, locations, trades, and companies when a file is accepted. Questions do not match raw text. Keep the original row.
