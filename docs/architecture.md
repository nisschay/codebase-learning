# How learn-code works

The private workspace contains two installable packages: `packages/core` (`learn-code`) has no runtime npm dependencies; `packages/media` (`learn-code-media`) owns the video and reading pipeline and depends on the core through explicit package exports. Asset paths resolve inside each package; saved runs still use the same `LEARN_CODE_HOME`.

## A video, end to end

1. **Snapshot** (`packages/media/src/learn.mjs`). The commit is extracted with a temporary Git index into `~/.learn-code/cache/checkout-<sha>`: no `.git`, no uncommitted files. PRs and changes instead lay out a workspace (`packages/media/src/sources.mjs`) where each top-level folder is one commit, plus a guide file (`PRS.md`, `CHANGES.md`). Code refs start with their folder (`pr-644/app/x.py`), so every line is tied to a commit.
2. **Storyboard** (`packages/media/src/claude.mjs`, `packages/media/src/learning.mjs`, `packages/media/prompts/`). Claude Code runs headless with only Read, Grep and Glob, no MCP servers, settings or hooks, in the snapshot folder. The run styles (`example`, `breaks`) instead run it in a scratch checkout with the dependencies linked, where it may also run `learn-code trace` and `why` ([prompts/real-runs.md](../packages/media/prompts/real-runs.md)); every run is logged to `<run>/traces/tN.json` (`LEARN_CODE_TRACE_LOG`), and a `values` or `verdict` scene must cite one and match it. A values item never holds text: it names a probe and which time it printed (`probe`, `hit`), and `prepare` reads the text from the log. One probe is one expression at one line, so a change is that probe printing something else later in the same run (`was`); labels and text play no part. A verdict must match the test results as committed and without the lines, and the exact lines cut. It and answers to [schema/storyboard.schema.json](../packages/media/schema/storyboard.schema.json) narrowed by the viewer's choices. `--style` applies only to part of the codebase: a PR or changes video has its own order, so the two are refused together.
3. **Checks** (`packages/media/src/storyboard.mjs`, `packages/media/player/player.html` `check()`). Ranges must exist and not be blank, cues must be exact phrases from the narration, narration must be speakable, and nothing on screen may overflow, wrap a title past two lines, or collide with the title. Failures go back to the same Claude session, up to three rounds.
4. **Voice** (`packages/media/src/voice.mjs`, `packages/media/src/text.mjs`). Words the Kokoro dictionary does not know go back to Claude once for respellings (`pronounce`). Kokoro runs locally through `uvx mlx_audio`; clips are cached by text, voice and speed.
5. **Frames** (`packages/media/src/render.mjs`, `packages/media/player/`). The player draws any moment as a pure function of time. Each style names a look (`STYLES[style].look`): `tour` is the transit map with code on the right; the run styles put code on the left, larger, with their own frame on top. `example` is a debugger (dark, a call stack, breakpoints where probes printed, a watch panel); `breaks` is an experiment (grid paper, a scoreboard of guards, deleted lines struck, the test command, a stamped verdict). The layout check tests geometry (overlaps, margins), not one look's coordinates. Headless Chromium screenshots each frame into ffmpeg, which muxes the narration. The video is written as `.part.mp4` and renamed when complete.

## A motion video

`learn-code-media motion <spec.json>` (`packages/media/src/motion.mjs`, `packages/media/motion/`). The teaching agent writes the spec, and no model is called here. A spec is scenes of three families: launch kinds (`hero`, `statement`, `metric`, `list`, `wipe`, `outro`), `concept` (objects and timed actions in Manim's units, drawn in SVG with KaTeX for math) and `custom` (the spec's own `(t, p, lib) => SVG`).

`checkSpec` holds each claim to something outside the spec:
- Code is read with `git show` at the spec's commit.
- Diff counts come from `git diff --numstat`.
- PR titles and states come from `gh pr view`.
- A metric's `source` must exist, and the ratio between its two numbers is computed, never written.

Narration goes through the same Kokoro path as the explainer, and a phrase in `at` is timed by its position in the narration. The page's `check()` reports anything outside the frame or under the captions, and any error thrown while drawing. `render.mjs` serves both pages. Its `page` option picks the page, and only local files load. A motion video may voice only some scenes and take a `--music` bed.

## Learning modes

Explain gives a direct answer. Teach pauses at a prediction, then follows the evidence. Challenge keeps the solution hidden until the learner asks. The selected method applies to every guide under `packages/core/skills/learn-code/modes/`. Personal installation copies those files for Codex and Claude Code without changing instructions.

[Adaptive practice](adaptive-practice.md) keeps learner-reported attempts in personal progress. `coaching.mjs` derives guidance and review dates from the ordered attempts for each topic. The teaching agent applies `curriculum.mjs` prompts to real code. The contribution check uses the same working snapshot as review, restores only selected test changes for the reproduction on HEAD and runs each command in a fresh scratch copy. Passing checks never write an assessment.

## The agent's tools

The teaching agent reads the code itself, in whatever language it is: no code under `packages/core/src/evidence/` parses source, knows a language or a test runner, or calls a model. Code there does only what reading cannot: git history, running the repo's own command with the agent's lines in a scratch copy, and memory across sessions. Per-language code was tried first (entry-point patterns, import graphs, test discovery and trace hooks per language) and removed: every language and framework needed its own heuristics, each had misses, and the agent already knows all of them.

- **One commit, read through git** (`repo.mjs`). `openRepo` resolves `--repo` and `--ref` to a `Repo` at one commit; files come from `ls-tree`, contents from one `cat-file --batch`, searches from `git grep` at that commit. `NOISE` leaves out dependencies, build output, lock files and binaries by path.
- **map** (`map.mjs`, `history.mjs`). Files by type, the team's guides by well-known names (README, CLAUDE.md, AGENTS.md, skills, ADRs), the files and folders at the top and CI config by path, churn and authors from `git log --name-only`, areas from the folder where the files fan out (`projectPrefix`), split one level further inside a folder that holds a quarter of the files across several subfolders (a monorepo's `apps/`, `areaFn`), reviewers from `gh pr list`. A top-level folder with 1000+ files and fewer than one commit per 50 files is copied in (vendored repositories, reference copies; `copiedIn`): it is named once and left out of everything else.
- **why** (`why.mjs`). `git log -L` for the lines, PR numbers from commit subjects or `gh pr list --search <sha>`, then `gh` for descriptions, reviews, line comments and issues; docs found by `git grep -w` for the file's name and any `--names`.
- **trace** (`trace.mjs`, `probe.mjs`). `--probe <file>:<line>=<code>` inserts the agent's code before the line, with `@@LC@@` replaced by a numbered tag; `--edit <file>:<start>-<end>=<code>` replaces lines. Ops use the committed line numbers and apply bottom-up; code without indentation takes the line's. A probe may go before the first line of an edit, not inside it. The command runs in a scratch worktree with a time limit; probe lines are collected from the output and from every JUnit-style XML report written during the run (`junitReports`, by mtime), which is also where failing test names come from. `--baseline` runs the unchanged copy first in a separate worktree so build caches cannot mask a change; without a report, the lines only the changed run printed that mention a failure (`failLines`) are shown and logged, since every runner names a failing test on such a line. Exit code 127 is reported as a command the shell could not find, not as a probe that was not reached. With `--baseline`, the changed run's time limit is five times the committed run's (at least 30 s), so a deletion that loops forever is stopped quickly and reported as a timeout.
- **Local review** (`snapshot.mjs`). Trace defaults to HEAD. With `--staged` it takes the index tree. With `--working` it updates a temporary index from tracked files plus explicit `--include` files. A temporary commit identifies the exact tree used for every probe. Local objects may persist until Git garbage collection. Neither mode moves a branch.
- **Scratch worktrees** (`scratch.mjs`). `trace` and drill baselines run in detached worktrees under the system temp folder. The runner links installed dependencies, redirects workspace links into the copy, copies `local.properties` and cleans up on exit or interruption. A probe can expose an editable installation that still loads the original checkout. Each scratch folder names its process in `.learn-code-owner`; the next run removes folders whose process is gone (a SIGKILL or a shell timeout skips `finally`). `runBounded` kills the whole process group on a timeout; `cleanEnv` puts the checkout's installed tools (its virtualenv, `node_modules/.bin`) first on PATH, the way the repo's own scripts see them.
- **Anchors** (`repo.mjs` `locate`). Rationale cards store a file, a line range and a hash of those lines (trailing spaces ignored). `locate` reports them as the same, moved (the identical lines found once elsewhere), changed or gone.
- **who** (`who.mjs`). People ranked for some lines, a file or a folder: each commit from `git log -L` (lines) or `git log -- <path>` counts `(wrote those lines ? 2 : 1) × 0.5^(age / 365 days)`, age measured back from the checked-out commit's date, so an old checkout is not all stale; reviewers of the newest PRs behind those commits (REST API, accounts typed `Bot` left out) add half that. Git names are joined to GitHub logins through the commit's author on GitHub. Anyone with no commit anywhere in the repo for a year (for someone known only from reviews: no review) counts 0.3 and is listed after everyone active; `activeKnowers` widens from the lines to the file to the folder until someone active is found.
- **areas** (`areas.mjs`). The agent writes the areas (it read the code); `areas set` checks every path against the commit and saves them in `.learn-code/areas.json`. The agent asks the learner which areas they know and records it with `areas rate --know <ids> --fuzzy <ids>` in the learner's progress; `startHere` ranks fuzzy areas next to known ones first.
- **drill** (`drill.mjs`). The agent gives two or three `--bug` candidates; `plant` runs the command once unchanged in a scratch worktree, then each candidate in random order with the hang bound, and keeps the first that fails with newly failing tests (or new failure lines). The learner's copy uses `git checkout-index` plus the bug, then `git init` and one commit, so the history holds no trace of the change and `git diff` shows only the learner's edits. Which candidate was planted is kept in the drill's JSON outside the copy and printed only by `reveal`.
- **Historical practice** (`drill replay`). The selected command must pass on the fix. Apply the specified test changes to a checkout of its first parent. Keep the fresh practice repository only if the command fails with diagnostic evidence. The agent checks that the failure matches the intended behavior. The original implementation diff is available at reveal.
- **Progress** (`progress.mjs`) is keyed by the repository's first commit, so clones and renamed folders share it, and by `git config user.name`. A suffix derived from the full learner name separates names that produce identical filenames. Earlier JSON records remain available to their named owner. Legacy Markdown without an owner stays on disk for manual review. The optional `progress note` action appends personal Markdown beside the profile. JSON holds self-ratings on the original scale, scores, area ratings and checked or revealed drills. Updates replace the row for that drill until reveal. Later checks leave the pre-reveal result intact.
- **Evals** (`evals/`). The skill is tested as a whole: `claude -p` in a scratch worktree of a real repo with the skill installed, learner turns resumed in one session, and `grade.mjs` checking each transcript deterministically.

## A reading page

`learn-code-media --mode read` (`packages/media/src/read.mjs`, `packages/media/prompts/read.md`, `packages/media/pages/read.html`). Claude, with only Read, Grep and Glob in the snapshot, writes a lesson to `lessonSchema`: sections of at most 40 lines, each split into notes of at most 12 lines. `checkLesson` holds it to the commit: real files, ranges inside them, notes in order inside their section and covering every line that is not blank, one right option per check, glossary terms that are used. Failures go back to the same session, up to three rounds. `lessonData` adds each section's lines from git and a GitHub link, and `buildPage` (`packages/media/src/pages.mjs`) inlines the fonts, `packages/media/pages/base.css`, the player's highlighter and the data into one HTML file. The lesson is reused when the repo, commit, question and choices match.

## Things that look odd and why

- **Bundled fonts** (`packages/media/player/fonts`, OFL). Layout is measured once in `init()`; if a fallback font is active then, every wrap is wrong and stays wrong. `window.fontsReady()` must resolve true before `init()`, and `openPlayer` fails loudly otherwise. This was the cause of an intro title wrapping to three lines over the chip.
- **`fixIds`**. Code says `id`; people say and read "ID". Applied to captions, prose on cards and the voice, never to code.
- **Quiz positions** are reordered deterministically (`balanceQuiz`), because models put the right answer in the middle.
- **`stackOf` stops at trunk branches**, so a stack never walks into release-to-main merge PRs.
- **Refs** (`packages/core/src/git.mjs`): a plain branch name is fetched and the newer tip is used when one contains the other. Divergent branches require a SHA; anything else (`HEAD~1`, a SHA) resolves locally. Values starting with `-` are rejected, since git would read them as options.
- **`NODE_TEST_CONTEXT` and `NODE_OPTIONS` are stripped** before running a repo's tests: a nested `node --test` that inherits them reports to the outer runner and prints no results.
- **`git grep` patterns use POSIX classes only** (`[[:space:]]`, `[A-Za-z0-9_]`). `git grep -E` does not understand `\s`, `\w` or `\b`; they silently match nothing.
- **Probe tags are printable** (`[[learn-code p0]]`): Gradle's XML report replaces control characters with `?`. A line seen both on the console and in a report counts once.
- **`trace` finds reports by what the run changed**, not by runner: every `.xml` file is listed with its modification time before the run, and any `.xml` with a `<testsuite` that is new or changed after it is a report. Time alone is not enough: a checkout gives committed files, test fixtures among them, a fresh time too. Every runner that can write JUnit XML works without learn-code knowing it.
- **One name per person** (`repo.person`). Git keeps whatever name each machine was set up with; names are joined when they share an email (used by at most three names) or match ignoring case, spaces and punctuation, and shown by the spelling on most commits. `map`, `who` and `why` all count people through it.
- **Run reuse**: a run folder is named after the repo, question, style and depth, and its saved storyboard is reused only when the repo, commit, question and choices all match.

## Where things live

| Path | What |
| --- | --- |
| `packages/core/bin/learn-code.mjs`, `packages/core/src/commands.mjs` | the dispatcher and the list of commands: the agent's tools, `feedback`, `install`, `doctor`; media has its own dispatcher for `learn` (default), `render`, `doctor` |
| `packages/core/src/evidence/` | the agent's tools: `map`, `why`, `trace` (`probe.mjs` runs it), `who`, `areas`, `drill`, `progress`, and their shared modules |
| `packages/media/pages/`, `packages/media/src/pages.mjs` | the self-contained reading page and its styles |
| `packages/media/motion/`, `packages/media/src/motion.mjs` | motion videos: the page, the spec format (`motion/README.md`) and its checks |
| `packages/core/src/feedback.mjs` | `learn-code feedback`: misses recorded in `~/.learn-code/feedback.jsonl` |
| `evals/` | learner turns on real repositories pinned at a commit, and what the agent's replies must show; `npm run eval` |
| `packages/core/skills/learn-code/` | the agent skill: main loop plus one file per branch in `modes/` |
| `packages/core/integrations/agents-snippet.md` | the block `install` writes into `AGENTS.md` / `CLAUDE.md` |
| `packages/core/integrations/learn-code-folder.md` | the `.learn-code/README.md` that `install --repo` writes |
| `<repo>/.learn-code/` | shared and committed: `map.md`, `areas.json`, `why/` rationale cards |
| `~/.learn-code/progress/` | personal, never committed: calibration checks, area ratings and drills per repo and learner |
| `~/.learn-code/drills/` | the learners' drill copies and what was planted in each |
| `~/.learn-code/cache` | snapshots, workspaces, voice clips |
| `~/.learn-code/runs/<slug>` | `brief.json`, `storyboard.json`, `narration/`, `stills/`, `explainer.mp4`; for a reading page `lesson.json` and `page.html` |

## Practice and guided lessons

The core ships a public exercise catalog under packages/core/library. The practice command selects a pinned historical replay and delegates execution to drill. It checks the clone identity and never fetches or installs dependencies.

The walkthrough command stores an agent-authored plan and current step under the personal learning folder. Repositories are pinned to full commits. Source receipts are checked through Git, and advancing reveals one explanation before showing the next question. The agent remains responsible for the meaning and connection of the code.

## Review, revision and sharing

The review command captures a Git diff and names both commits. The agent interprets the change and runs the project tests. Progress revisit reads personal takeaways, weak spots and recent drills without revealing solutions. Walkthrough export validates the pinned receipts, removes local repository paths and personal progress, and writes a standalone HTML lesson. Explanations are included in that file and must be checked before sharing. Media renders also write approximate SRT subtitles and a transcript from the prepared narration timeline.

## Learning across revisions

`review --predict` compares the same trees as a normal review and names changed paths before revealing the patch. `areas --focus` follows one hop of the agent-authored map and flags touched paths. `walkthrough changes` compares cited files with each repository's committed HEAD. None of these commands infers dependencies or intent.

[Learning paths](learning-paths.md) use portable JSON or standalone HTML. Both exports include authored explanations, optional principles and a final challenge. The JSON importer binds each repository name to a local path and revalidates citations before starting at step one. Media converts a short lesson step into ordinary motion scenes checked against its pinned commit.
