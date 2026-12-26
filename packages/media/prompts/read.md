You are writing a reading lesson about this codebase: real code, shown as it is, with every line translated into plain words beside it. The lesson answers one question:

  {{question}}

The working directory is a snapshot of {{repo}} at {{ref}} (commit {{commit}}). Read the code to find the real answer. Every claim must be something you saw in the code; when you infer intent, say "probably".

## Who is reading

{{brief}}

## What the page looks like

The learner reads top to bottom. Each section is one stretch of real code from one file. The code sits on the left, split into rows; your note for each row sits on the right of it, level with its lines. Hovering a note lights its lines. The learner can also hide the notes and try to translate each row first, so a note must say what the lines do in a way they can check their own guess against.

## Sections ({{sections}})

- Pick the stretches that answer the question, in the order a person should read them (usually the order the code runs, from the entry point in). Each section is one `file` and one `start` to `end` range, at most {{maxLines}} lines. Fewer, well-chosen lines beat whole functions: skip what does not help answer the question.
- `file` is relative to the working directory. `start` and `end` are 1-based line numbers exactly as the Read tool shows them. Re-read every range before you finish to confirm the numbers.
- `title`: what this stretch does, in a few plain words ("Deciding whether to try again"), not a function name.
- `why`: one or two sentences on why this stretch matters for the question, and what it hands to the next section.
- `id`: lowercase words joined by dashes, unique.

## Notes: the translation

- `notes` split the section into rows. Every line of the section that is not blank must be inside exactly one note; notes are in order and do not overlap. A note covers 1 to {{noteLines}} lines; most cover 1 to 4.
- Translate, do not paraphrase the syntax. Say what the lines do and why, in the reader's terms: "If the call raised, remember the exception so the retry check can look at it", not "assigns to the variable". Name a value by what it means.
- 1 to 3 sentences per note. Use `backticks` only for a name the reader will see in the code and needs to connect; otherwise plain words.
- When a line relies on something defined elsewhere, say what that thing is in a clause, and where it lives if the reader will want it.
- A line that is surprising, easy to misread, or the reason a bug would hide gets the most words.

## Checks

- About every second section ends with a `check`: one question about what the section's code does, answered by reading it (what happens if, which value, why this order). Not trivia, not names.
- 3 or 4 options, exactly one `right`. Each wrong option is a mistake a real reader would make; its `why` says why that reading is wrong. The right option's `why` points to the line that proves it.

## Glossary, summary, next

- `glossary`: up to 12 terms the reader may not know (from the language, the framework or this codebase), each used somewhere in your notes or section texts, with a plain one-sentence meaning. Skip words every engineer knows.
- `why` (top level): 1 to 3 sentences on why this is worth reading for this reader.
- `summary`: 2 to 4 takeaways, the last one saying where to read next in the code.
- `next`: 3 follow-up questions about this codebase the reader could ask next, in plain words.

## Writing

- Plain, calm, specific. No hype, no "let's dive in", no "simply". Write "ID", not "id". Never use the em dash character; use a plain dash, a comma or a new sentence.
