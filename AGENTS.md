# CoopAI

This file is the operating card for coding agents. The product source is in `docs/`. Do not paste those files into prompts.

- `docs/product-brief.md` is what we are building and why.
- `docs/product-screens.pdf` is the page designs.
- `docs/answer-design-guide.pdf` is the answer layout and the color palette.
- `docs/architecture.md` is how the build fits together.
- `docs/progress.md` is the stage board. Update it when a step changes, and show that table in the status note.

Commit, open pull requests, and comment only in `raneyja/CoopAI-Command-Center`. Do not touch any other CoopAI repository. Do not import or copy a prior prototype. This repo starts fresh.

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

### Answers

There is one answer route, for a project and for the portfolio. The portfolio uses that route over every project the person can open.

- The model splits the question into parts and writes from tool results. Each part keeps only the filters that part asked for.
- Code computes every number. Code rejects a number or a scope the tool did not return.
- Show every part the data can answer. One plain sentence for each part it cannot. A failed part does not hide a verified part.
- Partial answers are normal. Do not keep a list of allowed missing pieces.
- Before any answer is computed, read the recent questions and the recent answers in this chat. The last 8 turns is enough. A new chat starts clean. Keep a working subject from the last real computed answer: measure, source, status, place, trade, and records. Take those from the computed answer fields: source line, scopes, card title, listed records, and ranking. Do not take the trade from the rest sentence. A gap sentence, a missing place, “show them”, and “are you sure?” leave that subject in place. Read every new question as its own ask first. Then choose one result. Standalone: the question names enough to answer: a source, a trade, a place, a measure, or the project. Answer that question. Do not carry the last trade or place. Tell the planner this question stands alone. Continue: the question is incomplete and points at the last answer: these locations, show them, the finish date, same for, are you sure. Fill only the missing slots from the working subject. Leave: the question keeps the measure and changes the scope: the entire project, the other trades, another named trade, another source. Drop the slots the question replaced. Leave keeps the current measure. After punch on Floor 1 and Floor 3, “what about the entire project?” means all open punch. After an Electrical finish, it means the project finish. After a leave, the new answer becomes the working subject. A later “show them” lists the new records. The sentence names the new subject. A gap still leaves the last real subject in place. The next complete question can still leave that subject. “Finish dates” is the same measure as “finish date”. “What are the finish dates for other trades?” shows each other trade and its latest scheduled finish. Leave out the trade just discussed. Show the first five, then show all. A trade finish date is the latest scheduled finish among that trade’s schedule activities. The same rule holds on a project, on the portfolio, and in a reopened recent chat. A question that names trades, places, floors, areas, or categories keeps that grain. A named status replaces the last status. A place the project does not have says that place is not here, in one plain sentence, and the working subject stays. Two places named as one path mean both, including places under them. Two sibling places from the last answer still mean either of those places. Rewrite a continuing or leaving follow-up into a complete question, with the kept trade, place, source, status, and records named. Then compute the answer from the accepted files. The sentence names the subject it kept, and any new place, status, or trade the follow-up named. Ordinary words such as should, these, those, that, and closed ones are not a missing place, trade, or file name. “Show them” lists the last real records, even when the sentence on screen is a gap. After a count, it lists those same records, with the earlier count sentence at the top. After a ranking, a list, a chart, or a two-part answer, it keeps that ranking, list, chart, records, sentences, and source line. “Are you sure?” keeps the last answer on screen.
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

### Changing answer behavior

Once answer code exists, quote the current prompt and the code checks before editing. Remove the old rule. Do not add a new sentence beside it.

After the change, run fresh wordings, including one two-part question where only one part can be answered. A wrong number shown as fact stops the change.
