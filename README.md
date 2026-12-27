# learn-code

Understand the code you work on, inside Codex or Claude Code.

- **Explain** gives a direct answer with source links.
- **Teach** asks you to predict, checks your answer and shows the missing step.
- **Challenge** gives you a real bug and keeps the repair hidden until you try.

Ask “Explain what my AI changed”, “Follow one message through the app” or “Give me a past bug to fix”.

## Install

The npm release is prepared but not published. With Node 22+ and Git, clone this repository and run one command.

```sh
npm run setup
```

Use `npm run setup:video` to include narrated videos and reading pages. Video currently needs Claude Code, an Apple Silicon Mac, ffmpeg, uv and Chromium. Setup checks these requirements. Open a new agent session after installation.

See [installation and release steps](docs/install.md).

## Try it

| What you want | Ask or run |
| --- | --- |
| Understand AI-written code | “Help me understand this change before I accept it.” |
| Predict the impact before reading the patch | `learn-code review --predict` |
| Explore one part of a saved team map | `learn-code areas --focus <id>` |
| Review the exact saved change | `learn-code review --working` |
| Pick a real bug | `learn-code practice list` |
| Start a verified exercise | `learn-code practice start missing-pause --repo /path/to/tenacity` |
| Follow a feature across projects | “Teach me how this client request reaches the server.” |
| Save a takeaway | `learn-code progress note "Next time, test a timeout."` |
| Revisit it later | “Revisit what I learned in this repo.” |
| Share a lesson | `learn-code walkthrough export <id> --out lesson.html` |

[Adaptive practice](docs/adaptive-practice.md) connects ten engineering topics to real code. Start with `learn-code curriculum`, use `learn-code progress next` for a practice suggestion, and check an independent repair with `learn-code contribute --help`.

[Two interactive lessons](docs/learning-paths.md) take you through a retry deadline and a handler test that uses a mock. Both finish with a new problem to solve independently.

[Four historical bugs, an async follow-up and a review example](docs/practice.md) explain how to get started. Run `learn-code --help` for all commands.

The agent reads and explains code. The tools provide Git history, exact revisions and actual test results. Experiments use scratch copies. Run only trusted projects and commands, since copies can share dependencies and environment variables.

## Make a video

```sh
learn-code-media --repo . --question "Why did retries run five times?" --depth short --yes
```

For a launch reel, an animated explainer in the style of 3Blue1Brown, or any other kind of video, ask your agent. It writes the scenes as a spec, and `learn-code-media motion spec.json` checks code ranges, diff counts, PRs and the existence of sources for metrics. Verify numeric claims against their sources before sharing. The format is in [packages/media/motion/README.md](packages/media/motion/README.md).

A full render saves a video and stills. Narrated runs also include subtitles and a transcript. Subtitle timing is approximate. Review the result before sharing. Use public or approved code for public posts. HTML lessons work offline and omit repository folder paths and personal progress. Their authored explanations and source references remain in the file.

## Share on a GitHub pull request

Enable Pull Request Artifacts in your GitHub account's Feature preview, authenticate gh, and install its official extension with gh extension install github/gh-pr-artifact.

    learn-code artifact --pr https://github.com/owner/repo/pull/123 --file lesson.html --commit <full-SHA>

This prepares the upload. Add --publish to send it to the PR's Artifacts tab. Use a Markdown report and --attach explainer.mp4 for video. The commit must identify the code the lesson actually describes. Reusing --name updates your own artifact. GitHub's preview may change. See [GitHub's reference](https://docs.github.com/en/pull-requests/reference/pull-request-artifacts).

## Develop

```sh
npm ci
npx playwright install chromium
npm run check
```

Changes to tools or skills also run `npm run eval`. These agent-based evaluations cost money and need local clones. See [evals](evals/README.md).

The core and media ship separately. Read [the architecture](docs/architecture.md) before changing either. Publish neither package until the release steps and checks pass.
