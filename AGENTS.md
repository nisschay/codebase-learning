# learn-code

Read [docs/architecture.md](docs/architecture.md) before changing the pipeline or the player.

- `npm run check` runs lint and the tests; both must pass. `test/player.test.mjs` drives the real player in Chromium.
- After changing `packages/media/player/player.html`, re-render one real run and look at the stills: `learn-code-media render --run <slug> --repo <repo> --no-video`, then open `~/.learn-code/runs/<slug>/stills`.
- The skill files are read by other agents in other repos. Keep `packages/core/skills/learn-code/SKILL.md` short; put branch detail in `modes/`, and keep every link in it pointing at a file that exists (a test checks this).
- Prose shown to people (narration, cards, docs, skills) uses plain hyphens, never em dashes.
- The agent reads code; the tools (`packages/core/src/evidence/`) never do. No code there parses source or knows a language, framework or test runner, and none calls a model: git, the repo's own commands in a scratch copy, and files under `.learn-code/` and `~/.learn-code/`. When a language or platform seems to need special handling, change the skill so the agent does it, not the tools.
- Tool tests use temp git repos (`fixtureRepo` in `test/evidence-helpers.mjs`, whose path has spaces), in a language learn-code has no code for (shell scripts) where it matters; anything that runs code asserts afterwards that no scratch worktree is left (`worktrees(dir) === 1`).
- Patterns passed to `repo.grep` use POSIX classes only (see "Things that look odd" in the architecture doc).
- When you change a tool, run it on a large real repository, read-only, and read the output as a learner would. A test keeps every `learn-code <command>` the skill names real.
- A change to the skill or a tool runs `npm run eval`: every case, on tenacity (Python) and t3code (TypeScript); see evals/README.md for setting them up. It calls `claude -p` and costs money; `--only <id>` for one case while iterating.

## Public pull requests

Use this public repository for development. Before pushing, review every outgoing commit, including deleted files, for private code, organization details, paths, credentials and personal learning data. Use public or synthetic examples only. Run `npm run check` before pushing and inspect the final PR diff, description and attachments before sharing. The [public data checks](test/public-data.test.mjs) cover known sources and files. They cannot determine whether arbitrary prose or code is safe to publish.

## Getting better from use (the maintainer loop)

learn-code improves from its misses, not from guesses about them. The skill tells every agent that teaches with it to record a wrong or missing result with `learn-code feedback add`; entries land in `~/.learn-code/feedback.jsonl` on that machine (people can send theirs over).

1. `learn-code feedback list`: read the open entries, newest last, grouped by command.
2. Reproduce each on the real repo at the recorded commit, read-only. An entry you cannot reproduce gets `learn-code feedback resolve <id> --fixed "not reproduced: <why>"`.
3. Pin it before fixing it: add a case to `evals/cases.json` (see [evals/README.md](evals/README.md)) whose learner turns lead to the miss and whose expectations fail now, with the verified fact and the entry's story in `why`.
4. Fix it where it belongs: in the skill when the agent taught or ran the wrong thing, in a tool when it printed something wrong about git or a run. Add a unit test for a tool change, then `npm run check` and `npm run eval` (every case, not only the new one). A fix that breaks another case is not done.
5. `learn-code feedback resolve <id> --fixed "<commit>; eval <case id>"`.

Prune cases only when the repository is gone or the fact stopped being true at a newer commit worth pinning instead (re-pin the commit; keep the case).
