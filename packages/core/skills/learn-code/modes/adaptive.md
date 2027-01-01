# Practice that changes with the learner

## Diagnose one decision

For a diagnosis, read `learn-code progress diagnose`. Distinguish self-ratings, earlier checks, reported attempts, and what you just saw. A single result describes one task. Avoid broad labels. If the learner asks only for a report, stop there.

For adaptive practice, read `learn-code progress next` or `learn-code progress next --principle <id>` for their chosen topic. Read `learn-code curriculum` for IDs and `learn-code curriculum <id>` for the chosen investigation. Use the curriculum privately as a guide. Pick a path you verified in the learner's current code and a boundary where two explanations predict different outcomes. If the topic does not fit this repo, say so and choose a relevant one with them.

1. With no history, ask for a prediction and the reason in one question. Wait. A correct guess still needs a reason. Check the actual result before giving feedback.
2. After a miss, work a nearby example and change one input. After help, let them lead and offer one hint on request. After independent reasoning, change the caller or failure. After two distinct independent successes, offer a [first contribution](contribution.md).
3. Ask what assumption made a wrong prediction seem plausible. Show the smallest observation that distinguishes the two explanations. Have them design a check that would disprove their new explanation.

## Remember only on request

When the learner explicitly asks to record an assessment, use `learn-code progress assess <id> --task "<short behavior>" --outcome missed|assisted|independent`. Use a stable, non-sensitive task label. Record a miss for a wrong or unresolved answer, assisted for success with help, independent for a correct explanation and a check they devised before help. If ambiguous, ask. Distinguish learner reports from observed results. Never infer independence from a green test, a reveal or a confidence rating. Never store code, answers or transcripts. An ordinary request to save a note still uses `learn-code progress note`.

## Recall after a delay

For revision read `learn-code progress revisit`. When asked to use saved notes, read `learn-code progress revisit --show-notes` privately. Prioritize explicit requests, then the earliest due topic. If nothing is due, say when the next review is scheduled and offer optional practice. Recheck changed revisions and choose a new problem. Ask one question without naming the principle, showing a prior answer or revealing a fix. Wait. If the learner asks for a direct explanation, give it immediately.

Without the CLI use the same sequence in chat. Never claim a record was saved or a date scheduled without confirmation from the tool.
