# learn-code

Learn the project you work on, inside Codex or Claude Code. Follow a feature, check an AI-written change, or try fixing a real bug before you see the solution.

| Ask for | Try saying |
| --- | --- |
| Explain | “Explain what my AI agent changed. What could go wrong?” |
| Teach | “Follow one message from the send button to the server. Let me predict what happens if it times out.” |
| Challenge | “Give me a past bug from this repo. Hide the fix until I try.” |

See [npm installation and release status](docs/install.md).

## Install once

From this folder with Node.js 22+, npm and Git, choose one command.

```sh
npm run setup          # skill and command-line tools
npm run setup:video    # everything above plus videos and reading pages
```

Open a new session in a project you trust and ask your question. Both commands install the tools globally and the skill in your personal Codex and Claude Code folders. They leave project files and global instruction files alone. Run the same command again to update. For GitHub discussions, sign in with `gh`.

Video uses Claude Code for research, a local Kokoro voice on Apple Silicon, Chromium, ffmpeg and uv. The video setup installs Chromium and checks the remaining prerequisites. The first narration downloads the voice model. Check what your agent can send to the model before using private code.

For the skill alone run `node packages/core/bin/learn-code.mjs install --personal`. It can read files and use Git without the tools. For a shared team installation, use `learn-code install --repo <folder>` and review the new project instructions before committing.

## Try a real bug

[Pick one of four real Python bugs](docs/practice.md). Start with a function that ran five times after retries were switched off. Or ask for a past bug in your own project. Without a project, try “Challenge me on cache expiry with a small example.”

Prefer to read a change first? [Review a proposed edit or follow a feature across three PRs](docs/walkthroughs.md).

For a feature spanning projects, ask for a guided lesson across your local client and server repositories. The agent can save a lesson with pinned source links and resume one question at a time.

## What changed?

Ask for a review of staged changes, saved working files, a commit, or a PR. The agent follows one concrete example, identifies the risky decision and checks it against source and tests. Ask for a direct explanation to skip the quiz.

```sh
learn-code trace "npm test" --staged
learn-code trace "npm test" --working --include src/new-file.js
learn-code progress note "I missed the first attempt. Try a timeout next."
```

Working mode includes tracked files. Add each relevant new file explicitly. A local snapshot writes Git objects without moving your branch. Never include secrets. Notes stay in personal Markdown under `~/.learn-code/progress/`. Ask the agent to revisit them later.

## How it works

![The learner asks; the agent with the learn-code skill reads the code and uses the learn-code tools for what reading cannot show: why and who, trace and drill, map and areas, and progress](docs/images/how-it-works.svg)

The agent reads the code itself. The `learn-code` command only does what reading cannot:

| Command | What it shows |
| --- | --- |
| `learn-code map` | The team's guides, build and CI files, the files that change most, who knows each area |
| `learn-code areas` | The repo's areas as the agent wrote them, checked against the commit, and which ones you said you know, so the agent starts next to them |
| `learn-code why <file>:<line>` | The commits, PRs, review comments and issues behind those lines |
| `learn-code who <file>:<line>` | Who still around knows that code, from who wrote it and who reviewed it |
| `learn-code trace "<test command>" --probe ...` | Runs the repo's own tests in a scratch copy with a print added, and shows the real values |
| `learn-code trace ... --edit <lines>= --baseline` | Deletes lines and reports which tests fail only without them, or that none do |
| `learn-code drill plant ...` | A copy of the code with one real bug planted that the tests catch; you find and fix it, with hints one step at a time |
| `learn-code progress` | Your past checks: how well your confidence matched your score, and your weak points |

Experiments run in temporary worktrees. Practice copies stay available until you clean them. These copies can share installed dependencies, environment variables and network access. Run only trusted projects and commands.

## Reading pages

```sh
learn-code-media --repo . --mode read --question "How does a retry decide to stop?"
```

One HTML file with the real code in rows and each row translated into plain words beside it, a check after every other stretch, a glossary on hover, and who to ask about each stretch. **Try it first** covers the notes so you translate each row yourself before you look. Claude picks the stretches; every range is checked against the commit and every line that is not blank must have a note.

![A reading page: real code in rows on the left, the plain-words note for each row on the right, a section list with progress on the side](docs/images/read-page.jpg)

## Videos

```sh
learn-code-media --repo . --question "Why did this retry run five times?" --depth short --yes
learn-code-media --repo ~/code/your-app                                   # asks what you want, step by step
learn-code-media --repo . --question "How does a message reach the model?" --style tour --yes
```

| Tour | Worked example | What breaks |
| --- | --- | --- |
| ![A tour scene: the stops along the top, the code, and a table of how task IDs are matched](docs/images/look-tour.jpg) | ![A debugger scene: dark, a call stack along the top, and a watch panel with values a real run printed, old ones struck out](docs/images/look-example.jpg) | ![An experiment scene: grid paper, a guard scoreboard, deleted lines struck through, test counts and a Caught stamp](docs/images/look-breaks.jpg) |

*One question about T3 Code's background wait tool, in three of the video looks.*

| Kind | Flag |
| --- | --- |
| A part of the code | `--question "..."` with `--style tour`, `bigpicture` or `why` |
| One real input, with the values a real run printed at each step, as a debugger session | `--style example` |
| What breaks when you delete the important lines, from real test runs, as an experiment with a scoreboard | `--style breaks` |
| A pull request or stack | `--pr 644` |
| What changed recently | `--changes 7d` |

Claude writes the storyboard from the code, a local voice (Kokoro, no API key) reads it, and every code range on screen is checked against the commit. Needs Claude Code, ffmpeg and [uv](https://docs.astral.sh/uv/) on an Apple Silicon Mac; run `learn-code-media doctor` to check. `--depth short|glance|standard|deep` sets the length (about 1, 2, 5 or 12 minutes), `--audience` the viewer, and `--note` anything else in your own words (what to spend the time on, what you already know, what to leave out).

## Development

```sh
npm ci
npx playwright install chromium
npm run check
```

The root is a private npm workspace. `packages/core` ships as `learn-code`; `packages/media` ships as `learn-code-media`. Both have explicit package file lists. `npm pack --workspace learn-code` and `npm pack --workspace learn-code-media` produce the installable archives. Neither package downloads Chromium during installation; install it explicitly when using media.

## How we test the agent

`npm run eval` gives a real agent learner conversations on real repositories (Android, iOS, web and a Python backend, plus public ones anyone can run: tenacity and T3 Code) and grades each reply from the transcript: did it run the right tools, does every `path:line` exist, did it follow the requested teaching method? These checks assess the agent. Learning outcomes need separate study. Cases run in parallel; a full run takes about 3 minutes. See [evals/README.md](evals/README.md).

## More

- [docs/architecture.md](docs/architecture.md): how the pipeline and the tools fit together, and where everything lives
- [docs/research/coding-struggles.md](docs/research/coding-struggles.md): the research behind the skill's design
- [AGENTS.md](AGENTS.md): working on learn-code itself
