# learn-code

Turn your coding agent into a teacher for your codebase. It teaches in conversation, and makes reading pages and narrated videos from the real code.

AI answers make people feel they understand code they could not change on their own. learn-code makes the agent teach instead: it asks before it explains, cites a `path:line` for every claim, and checks answers by running the code. It knows no language, so a Kotlin app, a Swift app, a Python backend and a TypeScript monorepo all work the same.

## Quick start

```sh
git clone https://github.com/nisschay/codebase-learning && cd codebase-learning
npm install && npm link                        # puts `learn-code` on your PATH
learn-code install --repo ~/code/your-app      # adds the skill and an AGENTS.md block; commit them
```

Then ask your agent things like:

- "I'm new here. Where should I start?"
- "Walk me through how billing works."
- "Why is this retry here? Can I delete it?"
- "Help me understand this diff before I merge it."
- "Give me a bug to find in the retry code."
- "Who should I ask about the payment webhooks?"

## How it works

![The learner asks; the agent with the learn-code skill reads the code and uses the learn-code tools for what reading cannot show: why and who, trace and drill, map and areas, bank and progress](docs/images/how-it-works.svg)

The agent reads the code itself. The `learn-code` command only does what reading cannot:

| Command | What it shows |
| --- | --- |
| `learn-code map` | The team's guides, build and CI files, the files that change most, who knows each area |
| `learn-code areas rate` | A map of the repo's areas where you mark each one Know, Fuzzy or New to me, so the agent starts next to what you know |
| `learn-code why <file>:<line>` | The commits, PRs, review comments and issues behind those lines |
| `learn-code who <file>:<line>` | Who still around knows that code; `who ask` saves a question for them and `who asks` drafts the message |
| `learn-code trace "<test command>" --probe ...` | Runs the repo's own tests in a scratch copy with a print added, and shows the real values |
| `learn-code trace ... --edit <lines>= --baseline` | Deletes lines and reports which tests fail only without them, or that none do |
| `learn-code drill plant ...` | A copy of the code with one real bug planted that the tests catch; you find and fix it, with hints one step at a time |
| `learn-code bank`, `progress` | Shared questions pinned to lines, spaced reviews, and how well your confidence matches your score |

Everything that runs code does it in a throwaway `git worktree`. Your checkout is never touched.

![The areas map: the repo's parts as cards joined by what they do to each other, each marked Know, Fuzzy or New to me](docs/images/areas-map.jpg)

## Reading pages

```sh
learn-code --repo . --mode read --question "How does a retry decide to stop?"
```

One HTML file with the real code in rows and each row translated into plain words beside it, a check after every other stretch, a glossary on hover, and who to ask about each stretch. **Try it first** covers the notes so you translate each row yourself before you look. Claude picks the stretches; every range is checked against the commit and every line that is not blank must have a note.

![A reading page: real code in rows on the left, the plain-words note for each row on the right, a section list with progress on the side](docs/images/read-page.jpg)

## Videos

```sh
learn-code --repo ~/code/your-app                                   # asks what you want, step by step
learn-code --repo . --question "How does a message reach the model?" --style tour --yes
```

| Tour | Worked example | What breaks |
| --- | --- | --- |
| ![A tour scene: the stops along the top, the code, and a table of how task IDs are matched](docs/images/look-tour.jpg) | ![A debugger scene: dark, a call stack along the top, and a watch panel with values a real run printed, old ones struck out](docs/images/look-example.jpg) | ![An experiment scene: grid paper, a guard scoreboard, deleted lines struck through, test counts and a Caught stamp](docs/images/look-breaks.jpg) |

*One question about T3 Code's background wait tool, in three of the video looks.*

| Kind | Flag |
| --- | --- |
| A part of the code | `--question "..."` with `--style tour`, `bigpicture`, `socratic`, `why`, `failure`, `rebuild` or `recall` |
| One real input, with the values a real run printed at each step, as a debugger session | `--style example` |
| What breaks when you delete the important lines, from real test runs, as an experiment with a scoreboard | `--style breaks` |
| A pull request or stack | `--pr 644` |
| What changed recently | `--changes 7d` |
| How a file got this way | `--history path/to/file` |
| An incident and its fix | `--incident notes.md --fix 651` |

Claude writes the storyboard from the code, a local voice (Kokoro, no API key) reads it, and every code range on screen is checked against the commit. Needs Claude Code, ffmpeg and [uv](https://docs.astral.sh/uv/) on an Apple Silicon Mac; run `learn-code doctor` to check. `--depth glance|standard|deep` sets the length (2, 5 or 12 minutes) and `--audience` the viewer. `--mode practice` starts a long tutoring session in a scratch copy instead.

## Does the teaching work?

`npm run eval` gives a real agent learner conversations on real repositories (Android, iOS, web, a Python backend and T3 Code) and grades each reply from the transcript: did it run the right tools, does every `path:line` exist, did it ask before explaining. Cases run in parallel; a full run takes about 3 minutes. See [evals/README.md](evals/README.md).

## More

- [docs/architecture.md](docs/architecture.md): how the pipeline and the tools fit together, and where everything lives
- [docs/research/coding-struggles.md](docs/research/coding-struggles.md): the research behind the skill's design
- [AGENTS.md](AGENTS.md): working on learn-code itself
