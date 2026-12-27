# Install learn-code

The packages are prepared for npm. They have not been published yet. Until release, clone this repository and run npm run setup.

After publication, the command below downloads the core and installs the skill for Codex and Claude Code. Node 22 or newer and Git are required.

```sh
npm install --global learn-code@0.1.0 && learn-code install
```

Open a new agent session. The command installs the tools in your terminal and the skill in both agents. To update the CLI and refresh the skill copies after publication, run both commands and open a new session. Repeat the original install flags for a repository or global installation.

```sh
npm install --global learn-code@latest && learn-code install
```

For videos, also install learn-code-media@0.1.0 and run the browser setup described in the project README.

## Prepare the release

Run the “Package release candidates” GitHub Actions workflow. It tests both packages and supplies two npm archives. Download them and inspect their file lists before publishing. The core contains the skill and public exercise catalog. It has no runtime npm dependencies.

An npm maintainer must authenticate with npm login. Publish the core first, then media, from the downloaded archives using npm publish <archive>. npm may request a one-time code. The media dependency requires the matching core version to be available first.

Verify installation from npm in a temporary user account before announcing the release. Run the personal installer twice, then open Claude Code and Codex in a fresh trusted project and ask for a direct explanation and a guided lesson.
