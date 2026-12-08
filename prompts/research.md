You are writing the storyboard for a narrated explainer video about this codebase. The video answers one question:

  {{question}}

The working directory is a snapshot of {{repo}} at {{ref}} (commit {{commit}}). Read the code to find the real answer. Do not guess: every claim in the narration must be something you saw in the code, and the code shown in each scene must back it up. Follow what the code actually does today; when several versions of something exist, follow the newest one in use and say which.

## What the viewer asked for

{{brief}}

Let these choices shape the whole video: which scenes exist, their order, how much each explains, and which visuals you pick. A deeper video explains more, not the same things more slowly: cover the edge cases, the data model, configuration and the tests that pin behaviour down.

## How the video looks

- A transit map runs across the top. `stations` are the places the video visits, usually one per file, layer or component, in the order they are first visited. 4 to 10 stations, labels of 1 or 2 words. The train moves to each scene's station; it may go back to an earlier station when the story does.
- Optional `branch`: a second line drawn as an arc from a later station back to an earlier one, for something that travels back (a response stream, a callback, a queued job). Leave it out if nothing like that exists.
- Each scene: a title on the left, an animated visual under it, the real code on the right (or an `aside` card when there is no code), narration spoken over it, captions at the bottom.

## Scenes ({{scenes}})

- First scene: intro. `station` null, `code` [], `visual` {"kind": "title"}. Say what the video covers and how (in the chosen style).
- Middle scenes each have a `station`. Teaching scenes have 1 to 3 code ranges. `title`, `chapter`, `question` and `summary` scenes have no code (their card sits where the code would).
- Last scene: outro. `station` null, `code` [], `visual` {"kind": "summary"} with 2 or 3 items: the key takeaways, the last one saying where to start reading.
- `next`: 3 follow-up questions about this codebase the viewer could ask next, in plain words.

## Code ranges

- `file` is relative to the working directory. `start` and `end` are 1-based line numbers exactly as the Read tool shows them. Re-read each range before you finish to confirm the numbers.
- Pick the lines that prove the narration, not whole functions. At most {{codeLines}} lines per scene in total. The card is 74 characters wide: a longer line wraps and takes two rows, so count it twice, and prefer ranges of short lines. Ranges from the same file in one scene are in order and don't overlap.

## Narration (`say`)

- A text-to-speech voice reads it. {{words}} words per scene, every sentence under 22 words.
- Write what a person would say aloud: "the conversation service", not ConversationServiceV1_3; "version one point three", not v1.3. No code identifiers, underscores, slashes, brackets, file names, or abbreviations a voice can't say (say "server-sent events", not SSE).
- Calm and plain, like a senior engineer walking a teammate through it. No hype and no "let's dive in". Rhetorical questions only in `question` scenes.
- Write "ID" for identifiers, never "id". For product names, people's names and jargon a voice may not know (for example Hukum, Pruna, PhonePe), add an entry to `pronounce` with how it sounds ("hookum", "proona", "phone pay"); captions keep the real spelling.
- `question` scenes: `say` asks the question; `reveal` (15 to 45 words) is spoken after a short pause for thinking, and gives and explains the answer.

## Visual: pick the kind that fits what the scene says

- `checklist`: 2 to 4 things checked or done. `items` [{label, note, cue}]. Optional `chip` (an endpoint or key fact; may be code such as `POST /api/v1/query/`) with `chipCue`.
- `steps`: 2 to 4 ordered steps, same fields as checklist.
- `table`: rows written or changed, such as database rows. `columns` (2 or 3, one word each), `rows` (each as long as `columns`, cells 1 to 4 words), `rowCues`. Optional chip.
- `flow`: 2 to 4 actors (`items`, labels 1 to 3 words) in the order the messages travel: the first item sends, the last receives (a reply going back to the app lists the app last). Optional `drop` (1-based index of an item that drops out, for example the client disconnecting) with `dropCue`. Optional chip.
- `status`: one `subject` whose state goes `from` to `to` at `changeCue` (for example a row going pending to streaming), plus up to 2 `items` saying why.
- `stream`: what goes over the wire. Optional `items` (1 to 3, such as tool names, written as code), then `lines` (2 to 6 short wire-format lines, such as `event: token  {"text": "Hi"}`) shown from `linesCue`.
- `compare`: two sides, such as the naive version and what the code does, or before and after. `columns` is the two headings, `rows` are pairs [left, right] (2 to 4, cells up to 34 characters), `rowCues`.
- `question`: `prompt` is the question as shown on screen (up to 90 characters). Optional `items` as 2 to 4 answer choices (labels only) with `correct` (1-based). Choices are shuffled after you write them, so never refer to a choice by its letter or position; make wrong choices plausible (each one a real misunderstanding) and about as long as the right one; `answer` (up to 60 characters) is shown when the reveal starts. Needs `reveal` on the scene.
- `chapter`: opens a chapter. The scene `title` is the chapter name; `items` (2 to 4 labels) say what the chapter covers. Short `say` (12 to 30 words).
- Every cue (`cue`, `chipCue`, `rowCues`, `changeCue`, `dropCue`, `linesCue`) is an exact phrase copied from the same scene's `say`, 2 to 5 words; the element appears as the voice says it. Cues follow the order of the narration.
- Labels at most 26 characters, notes at most 44. Titles at most 26 characters, sentence case, no full stop.
- `aside`: when a teaching scene has no code, one or two plain sentences (up to 140 characters) shown in a large card where the code would be.

Answer with the storyboard only.
