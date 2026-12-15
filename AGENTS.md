# CoopAI

This file is the operating card for coding agents. The product brief, the screen set, and the answer design guide are the product source. Do not paste them into prompts.

Commit, open pull requests, and comment only in `raneyja/CoopAI-Command-Center`. Do not touch any other CoopAI repository.

## Git

- Start each slice from `main` on its own branch. A slice is one behavior.
- Commit when that piece works. The subject says what changed. One or two sentences say why.
- Do not commit keys, tokens, or local database files.
- Open a pull request when the slice is done and the practice check has passed. Describe the behavior and the result.
- The owner merges. Do not merge your own pull request.
- A merge does not publish the app.
- The report's first line is `Needs you: merge` when a pull request is waiting. Otherwise the first line is `No action needed`.

## Answers

There is one answer route, for a project and for the portfolio. The portfolio uses that route over every project the person can open.

- The model splits the question into parts and writes from tool results. Each part keeps only the filters that part asked for.
- Code computes every number. Code rejects a number or a scope the tool did not return.
- Show every part the data can answer. One plain sentence for each part it cannot. A failed part does not hide a verified part.
- Partial answers are normal. Do not keep a list of allowed missing pieces.
- A request to see records becomes a list, with that list's count at the top.
- Answer code does not mention a sample project, company, hall, or record.

## Voice

Every screen speaks as a person who has the project in front of them. The finding comes first, in the customer's words. A gap is one sentence that says what is not here, then stop. No apology, no essay, and no "as an AI."

Never show these words: catalog, lookup, partial, register, field, publication, not established.

The model phrases the sentence from the tool result. Code rejects a sentence that uses those words. Do not add a canned line for each kind of gap.

## Data

Standardize dates, statuses, locations, trades, and companies when a file is accepted. Questions do not match raw text. Keep the original row.

## Changing answer behavior

Once answer code exists, quote the current prompt and the code checks before editing. Remove the old rule. Do not add a new sentence beside it.

After the change, run fresh wordings, including one two-part question where only one part can be answered. A wrong number shown as fact stops the change.
