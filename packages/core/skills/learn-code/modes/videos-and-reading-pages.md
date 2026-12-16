# Make a video or reading page

For a video request, produce the MP4 when the tools are available. Check `learn-code-media doctor` first. Claude Code reads source, Kokoro voices the lesson locally, and the player adds captions. For a public demo, use public or approved code and inspect the stills and narration for sensitive information. Never publish automatically.

    learn-code-media --repo . --question "Why did this function run five times?" --depth short --yes
    learn-code-media --repo . --pr 643 --single --yes
    learn-code-media --repo . --changes 7d --yes
    learn-code-media --repo . --mode read --question "When do retries stop?" --yes

Use short for a roughly one-minute demo. Pick one surprising behavior and show the proof. Use example for observed values or breaks for deletion experiments via --style. Omit --single to follow a PR stack. For text, explain the requested PRs directly in chat. For reading pages choose one code question. Check the output and link it. If generation is unavailable, say which dependency is missing and offer a written walkthrough.

Each render also writes captions.srt with approximate timing and transcript.md for review and sharing. Inspect both alongside the video.

## Publish on a GitHub pull request

GitHub's Pull Request Artifacts preview accepts our self-contained HTML lessons and Markdown reports with video attachments. Check that the user enabled the preview and installed the official extension with gh extension install github/gh-pr-artifact. Never install it silently.

First verify the PR URL and the exact reviewed head commit. Export a lesson with learn-code walkthrough export, or write a short Markdown report describing the video and verified results. Do not attach private notes or an entire run folder. The lesson's source receipts must describe the selected commit, or clearly name other compared revisions. A commit association labels evidence and does not verify its claims.

    learn-code artifact --pr <URL> --file lesson.html --commit <full-SHA>
    learn-code artifact --pr <URL> --file report.md --commit <full-SHA> --attach explainer.mp4

The command prepares an upload. Inspect it and the document before publishing. Add --publish only when publication is requested. Reuse a stable --name to update your own artifact. Always use the commit that was actually checked, even if the PR changed since generation. If the preview is unavailable, provide the local HTML or video and report the publishing error. Do not claim it was uploaded.
