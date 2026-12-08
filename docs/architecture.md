# How learn-code works

## A video, end to end

1. **Snapshot** (`src/learn.mjs`). The commit is extracted with `git archive` into `~/.learn-code/cache/src-<sha>`: no `.git`, no uncommitted files. PRs, changes, history and incidents instead lay out a workspace (`src/sources.mjs`) where each top-level folder is one commit or a folder of notes, plus a guide file (`PRS.md`, `CHANGES.md`, `HISTORY.md`, `INCIDENT.md`). Code refs start with their folder (`pr-644/app/x.py`), so every line is tied to a commit.
2. **Storyboard** (`src/claude.mjs`, `src/learning.mjs`, `prompts/`). Claude Code runs headless with only Read, Grep and Glob, no MCP servers, settings or hooks, in the snapshot folder. The run styles (`example`, `breaks`) instead run it in a scratch checkout with the dependencies linked, where it may also run `learn-code trace` and `why` ([prompts/real-runs.md](../prompts/real-runs.md)); every run is logged to `<run>/traces/tN.json` (`LEARN_CODE_TRACE_LOG`), and a `values` or `verdict` scene must cite one and match it. A values item never holds text: it names a probe and which time it printed (`probe`, `hit`), and `prepare` reads the text from the log. One probe is one expression at one line, so a change is that probe printing something else later in the same run (`was`); labels and text play no part. A verdict must match the test results as committed and without the lines, and the exact lines cut. It and answers to [schema/storyboard.schema.json](../schema/storyboard.schema.json) narrowed by the learner's choices.
3. **Checks** (`src/storyboard.mjs`, `player/player.html` `check()`). Ranges must exist and not be blank, cues must be exact phrases from the narration, narration must be speakable, and nothing on screen may overflow, wrap a title past two lines, or collide with the title. Failures go back to the same Claude session, up to three rounds.
4. **Voice** (`src/voice.mjs`, `src/text.mjs`). Words the Kokoro dictionary does not know go back to Claude once for respellings (`pronounce`). Kokoro runs locally through `uvx mlx_audio`; clips are cached by text, voice and speed.
5. **Frames** (`src/render.mjs`, `player/`). The player draws any moment as a pure function of time. Each style names a look (`STYLES[style].look`): `tour` is the transit map with code on the right; the run styles put code on the left, larger, with their own frame on top. `example` is a debugger (dark, a call stack, breakpoints where probes printed, a watch panel); `breaks` is an experiment (grid paper, a scoreboard of guards, deleted lines struck, the test command, a stamped verdict). The layout check tests geometry (overlaps, margins), not one look's coordinates. Headless Chromium screenshots each frame into ffmpeg, which muxes the narration. The video is written as `.part.mp4` and renamed when complete.

## The agent's tools

The teaching agent reads the code itself, in whatever language it is: no code under `src/evidence/` parses source, knows a language or a test runner, or calls a model. Code there does only what reading cannot: git history, running the repo's own command with the agent's lines in a scratch copy, and memory across sessions. Per-language code was tried first (entry-point patterns, import graphs, test discovery and trace hooks per language) and removed: every language and framework needed its own heuristics, each had misses, and the agent already knows all of them.

- **One commit, read through git** (`repo.mjs`). `openRepo` resolves `--repo` and `--ref` to a `Repo` at one commit; files come from `ls-tree`, contents from one `cat-file --batch`, searches from `git grep` at that commit. `NOISE` leaves out dependencies, build output, lock files and binaries by path.
- **map** (`map.mjs`, `history.mjs`). Files by type, the team's guides by well-known names (README, CLAUDE.md, AGENTS.md, skills, ADRs), the files and folders at the top and CI config by path, churn and authors from `git log --name-only`, areas from the folder where the files fan out (`projectPrefix`), split one level further inside a folder that holds a quarter of the files across several subfolders (a monorepo's `apps/`, `areaFn`), reviewers from `gh pr list`. A top-level folder with 1000+ files and fewer than one commit per 50 files is copied in (vendored repositories, reference copies; `copiedIn`): it is named once and left out of everything else.
- **why** (`why.mjs`). `git log -L` for the lines, PR numbers from commit subjects or `gh pr list --search <sha>`, then `gh` for descriptions, reviews, line comments and issues; docs found by `git grep -w` for the file's name and any `--names`.
- **trace** (`trace.mjs`, `probe.mjs`). `--probe <file>:<line>=<code>` inserts the agent's code before the line, with `@@LC@@` replaced by a numbered tag; `--edit <file>:<start>-<end>=<code>` replaces lines. Ops use the committed line numbers and apply bottom-up; code without indentation takes the line's. The command runs in a scratch worktree with a time limit; probe lines are collected from the output and from every JUnit-style XML report written during the run (`junitReports`, by mtime), which is also where failing test names come from. `--baseline` runs the unchanged copy first in the same worktree, so the two runs differ only by the ops; without a report, the lines only the changed run printed that mention a failure (`failLines`) are shown and logged, since every runner names a failing test on such a line. Exit code 127 is reported as a command the shell could not find, not as a probe that was not reached. With `--baseline`, the changed run's time limit is five times the committed run's (at least 30 s), so a deletion that loops forever is stopped quickly and reported as a hang.
- **Scratch worktrees** (`scratch.mjs`). `trace` and `bank add|check --run` run code in `git worktree add --detach` under the system temp folder, link in `node_modules`, copy `local.properties`, and remove it in `finally` and on Ctrl-C. `runBounded` kills the whole process group on a timeout; `cleanEnv` puts the checkout's installed tools (its virtualenv, `node_modules/.bin`) first on PATH, the way the repo's own scripts see them.
- **Anchors** (`repo.mjs` `locate`). Bank questions and rationale cards store a file, a line range and a hash of those lines (trailing spaces ignored). `locate` reports them as the same, moved (the identical lines found once elsewhere), changed or gone.
- **Progress** (`progress.mjs`) is keyed by the repository's first commit, so clones and renamed folders share it, and by `git config user.name`. Spacing is Leitner boxes (due after 0, 1, 3, 7, 16 or 35 days); calibration is confidence read as an expected score, minus the actual score, over the last 20 answers.
- **Evals** (`evals/`). The skill is tested as a whole: `claude -p` in a scratch worktree of a real repo with the skill installed, learner turns resumed in one session, and `grade.mjs` checking each transcript deterministically.

## Things that look odd and why

- **Bundled fonts** (`player/fonts`, OFL). Layout is measured once in `init()`; if a fallback font is active then, every wrap is wrong and stays wrong. `window.fontsReady()` must resolve true before `init()`, and `openPlayer` fails loudly otherwise. This was the cause of an intro title wrapping to three lines over the chip.
- **`fixIds`**. Code says `id`; people say and read "ID". Applied to captions, prose on cards and the voice, never to code.
- **Quiz positions** are reordered deterministically (`balanceQuiz`), because models put the right answer in the middle.
- **`stackOf` stops at trunk branches**, so a stack never walks into release-to-main merge PRs.
- **Refs** (`src/git.mjs`): a plain branch name is fetched and `origin/<name>` preferred; anything else (`HEAD~1`, a SHA) resolves locally. Values starting with `-` are rejected, since git would read them as options.
- **`NODE_TEST_CONTEXT` and `NODE_OPTIONS` are stripped** before running a repo's tests: a nested `node --test` that inherits them reports to the outer runner and prints no results.
- **`git grep` patterns use POSIX classes only** (`[[:space:]]`, `[A-Za-z0-9_]`). `git grep -E` does not understand `\s`, `\w` or `\b`; they silently match nothing.
- **Probe tags are printable** (`[[learn-code p0]]`): Gradle's XML report replaces control characters with `?`. A line seen both on the console and in a report counts once.
- **`trace` finds reports by modification time**, not by runner: any `.xml` with a `<testsuite` written during the run, so every runner that can write JUnit XML works without learn-code knowing it.
- **Run reuse**: a run folder is named after the repo, question, style and depth, and its saved storyboard is reused only when the repo, commit, question and choices all match (pace only changes the voice).

## Where things live

| Path | What |
| --- | --- |
| `bin/learn-code.mjs` | command dispatcher: `learn` (default), `render`, `install`, `doctor`, and the agent's tools |
| `src/evidence/` | the agent's tools: `map`, `why`, `trace` (`probe.mjs` runs it), `bank`, `progress`, and their shared modules |
| `src/feedback.mjs` | `learn-code feedback`: misses recorded in `~/.learn-code/feedback.jsonl` |
| `evals/` | learner turns on real repositories pinned at a commit, and what the agent's replies must show; `npm run eval` |
| `skills/learn-code/` | the agent skill: main loop plus one file per branch in `modes/` |
| `skills/codebase-tutor/` | the long-form tutor's system prompt; the CLI reads it from here, `install` does not copy it |
| `integrations/agents-snippet.md` | the block `install` writes into `AGENTS.md` / `CLAUDE.md` |
| `integrations/learn-code-folder.md` | the `.learn-code/README.md` that `install --repo` writes |
| `integrations/ci/learn-code.yml` | an example CI job for the shared folder; not installed |
| `<repo>/.learn-code/` | shared and committed: `map.md`, `why/` rationale cards, `bank/` questions |
| `~/.learn-code/progress/` | personal, never committed: calibration and review schedule per repo and learner |
| `~/.learn-code/cache` | snapshots, workspaces, voice clips, question menus |
| `~/.learn-code/runs/<slug>` | `brief.json`, `storyboard.json`, `narration/`, `stills/`, `explainer.mp4`, tutor state |
