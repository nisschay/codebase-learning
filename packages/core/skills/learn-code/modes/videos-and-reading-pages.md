# Make a video or reading page

For a video request, produce the MP4 when the tools are available. Check `learn-code-media doctor` first. Claude Code reads source, Kokoro voices the lesson locally, and the player adds captions. For a public demo, use public or approved code and inspect the stills and narration for sensitive information. Never publish automatically.

    learn-code-media --repo . --question "Why did this function run five times?" --depth short --yes
    learn-code-media --repo . --pr 643 --single --yes
    learn-code-media --repo . --changes 7d --yes
    learn-code-media --repo . --mode read --question "When do retries stop?" --yes

Use short for a roughly one-minute demo. Pick one surprising behavior and show the proof. Use example for observed values or breaks for deletion experiments via --style. Omit --single to follow a PR stack. For text, explain the requested PRs directly in chat. For reading pages choose one code question. Check the output and link it. If generation is unavailable, say which dependency is missing and offer a written walkthrough.

Each render also writes captions.srt with approximate timing and transcript.md for review and sharing. Inspect both alongside the video.
