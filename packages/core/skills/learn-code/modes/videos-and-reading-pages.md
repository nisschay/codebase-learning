# Make a video or reading page

For a video request, produce the MP4 when the tools are available. Check `learn-code-media doctor` first. Claude Code reads source, Kokoro voices the lesson locally, and the player adds captions. For a public demo, use public or approved code and inspect the stills and narration for sensitive information. Never publish automatically.

    learn-code-media --repo . --question "Why did this function run five times?" --depth short --yes
    learn-code-media --repo . --pr 643 --single --yes
    learn-code-media --repo . --changes 7d --yes
    learn-code-media --repo . --mode read --question "When do retries stop?" --yes

Use short for a roughly one-minute demo. Pick one surprising behavior and show the proof. Use example for observed values or breaks for deletion experiments via --style. Omit --single to follow a PR stack. For text, explain the requested PRs directly in chat. For reading pages choose one code question. Check the output and link it. If generation is unavailable, say which dependency is missing and offer a written walkthrough.

Each render also writes captions.srt with approximate timing and transcript.md for review and sharing. Inspect both alongside the video.

## Pick the kind of video

Ask which kind the person wants, unless the request already says:

- **Walkthrough**: a narrated tour of real code, a PR or recent changes. Use `learn-code-media` above.
- **Launch reel**: 20 to 40 seconds of bold type, counters and cards for a release or a post, like a product launch video. It usually has no narration.
- **Animated concept**: one idea drawn and moved on a black canvas, with narration, in the manner of 3Blue1Brown. Examples are a backoff curve, how a queue drains, or why an index makes a lookup fast.
- **Anything else**: describe it in their words and build it from the scenes below. Use custom scenes for what no kind covers.

For a launch reel, an animated concept or anything else, write a spec and render it with `learn-code-media motion`. `learn-code-media motion --help` prints where the spec format guide is. Read that guide before writing the spec.

1. Read the code, the PRs and the runs first, as for any lesson. Every claim needs evidence:
   - Code cards and code objects cite `file`, `start` and `end` at the spec's `commit`.
   - A diff card cites its `base`.
   - A list of PRs cites their numbers.
   - Every metric names its `source`: a PR, a commit, `path:line` or a URL.
   Never invent a number. Measure it with `learn-code trace`, or quote the PR that measured it.
2. Keep it short. A launch reel has 6 to 10 scenes of a few words each. A concept animation has 3 to 6 narrated scenes, and each one builds one picture step by step, timed to phrases of its narration.
3. Run `learn-code-media motion spec.json --repo . --check-only`. Fix every problem it lists, then render without `--check-only`.
4. Look at every still in `stills/` and at a few moments mid-scene. Fix anything off-frame, crowded or hard to read, and render again.
5. Link `video.mp4` and say what each number on screen rests on.

Pass the spec as a file, or as `-` with the JSON on standard input.

    learn-code-media motion launch.json --repo . --check-only
    learn-code-media motion launch.json --repo . --music ~/bed.mp3

## Publish on a GitHub pull request

GitHub's Pull Request Artifacts preview accepts our self-contained HTML lessons and Markdown reports with video attachments. Check that the user enabled the preview and installed the official extension with gh extension install github/gh-pr-artifact. Never install it silently.

First verify the PR URL and the exact reviewed head commit. Export a lesson with learn-code walkthrough export, or write a short Markdown report describing the video and verified results. Do not attach private notes or an entire run folder. The lesson's source receipts must describe the selected commit, or clearly name other compared revisions. A commit association labels evidence and does not verify its claims.

    learn-code artifact --pr <URL> --file lesson.html --commit <full-SHA>
    learn-code artifact --pr <URL> --file report.md --commit <full-SHA> --attach explainer.mp4

The command prepares an upload. Inspect it and the document before publishing. Add --publish only when publication is requested. Reuse a stable --name to update your own artifact. Always use the commit that was actually checked, even if the PR changed since generation. If the preview is unavailable, provide the local HTML or video and report the publishing error. Do not claim it was uploaded.
