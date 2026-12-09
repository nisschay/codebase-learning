# learn-code-media

Make a reading page or narrated video from real code. This optional add-on uses `learn-code` for repository access and real test runs.

```sh
npx --package playwright@1.65.2 playwright install chromium
learn-code-media doctor
learn-code-media --repo . --mode read --question "How does a retry decide to stop?"
learn-code-media --repo . --question "How does a message reach the model?" --style tour --yes
learn-code-media render --run <slug> --no-video
```

Requires Node.js 22+, git and a logged-in Claude Code. Video also requires ffmpeg, uv and an Apple Silicon Mac for the local Kokoro voice. Chromium is installed explicitly, never by an npm install hook.

Saved runs stay in `~/.learn-code/runs` and caches in `~/.learn-code/cache`. Existing runs work with `learn-code-media render`; the old `learn-code render` and video flags now print a migration hint.

See the [project README](https://github.com/nisschay/codebase-learning#readme) for the styles, depth options and development setup.
