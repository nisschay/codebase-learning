# learn-code

Turn your coding agent into a teacher for your codebase. It teaches in conversation. An optional media package makes reading pages and narrated videos from the real code.

AI answers make people feel they understand code they could not change on their own. learn-code makes the agent teach instead: it asks before it explains, cites a `path:line` for every claim, and checks answers by running the code. It knows no language, so a Kotlin app, a Swift app, a Python backend and a TypeScript monorepo all work the same.

## Quick start

```sh
git clone https://github.com/nisschay/codebase-learning && cd codebase-learning
npm install --global ./packages/core          # puts `learn-code` on your PATH; no media dependencies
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

Everything that runs code does it in a throwaway `git worktree`. Your checkout is never touched.

## Reading pages

Install the add-on from this checkout:

```sh
npm pack --workspace learn-code --workspace learn-code-media
npm install --global ./learn-code-0.1.0.tgz ./learn-code-media-0.1.0.tgz
npx --package playwright@1.65.2 playwright install chromium
```

The add-on depends on the core. Until both packages are published, install the two local archives together as shown above. Installing the core alone needs Node.js 22+ and git, and does not download a browser. GitHub history and reviews also use `gh`.


```sh
learn-code-media --repo . --mode read --question "How does a retry decide to stop?"
```

One HTML file with the real code in rows and each row translated into plain words beside it, a check after every other stretch, a glossary on hover, and who to ask about each stretch. **Try it first** covers the notes so you translate each row yourself before you look. Claude picks the stretches; every range is checked against the commit and every line that is not blank must have a note.

![A reading page: real code in rows on the left, the plain-words note for each row on the right, a section list with progress on the side](docs/images/read-page.jpg)

## Videos

```sh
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

Claude writes the storyboard from the code, a local voice (Kokoro, no API key) reads it, and every code range on screen is checked against the commit. Needs Claude Code, ffmpeg and [uv](https://docs.astral.sh/uv/) on an Apple Silicon Mac; run `learn-code-media doctor` to check. `--depth glance|standard|deep` sets the length (2, 5 or 12 minutes), `--audience` the viewer, and `--note` anything else in your own words (what to spend the time on, what you already know, what to leave out).

## Development

```sh
npm ci
npx playwright install chromium
npm run check
```

The root is a private npm workspace. `packages/core` ships as `learn-code`; `packages/media` ships as `learn-code-media`. Both have explicit package file lists. `npm pack --workspace learn-code` and `npm pack --workspace learn-code-media` produce the installable archives. Neither package downloads Chromium during installation; install it explicitly when using media.

## Does the teaching work?

`npm run eval` gives a real agent learner conversations on real repositories (Android, iOS, web and a Python backend, plus public ones anyone can run: tenacity and T3 Code) and grades each reply from the transcript: did it run the right tools, does every `path:line` exist, did it ask before explaining. Cases run in parallel; a full run takes about 3 minutes. See [evals/README.md](evals/README.md).

## More

- [docs/architecture.md](docs/architecture.md): how the pipeline and the tools fit together, and where everything lives
- [docs/research/coding-struggles.md](docs/research/coding-struggles.md): the research behind the skill's design
- [AGENTS.md](AGENTS.md): working on learn-code itself
