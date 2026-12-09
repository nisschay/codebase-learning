# Evals: an agent teaching with the skill, on real repositories

Unit tests (`npm test`) check the commands on small fixture repos. These check what matters in the end: an agent that follows `packages/core/skills/learn-code/SKILL.md` on a real codebase asks before it explains, cites lines that exist, runs things instead of guessing, and lands on the facts a person verified by hand.

    npm run eval                           # every case whose repository is cloned here (claude must be on PATH)
    npm run eval -- --only why-otp-guard
    npm run eval -- --model haiku          # the model to grade (default sonnet); --budget <usd> per turn (default 5)
    npm run eval -- --repos ~/clones       # also look in this folder (or set LEARN_CODE_EVAL_REPOS, colon-separated)
    npm run eval -- --jobs 2               # cases running at once (default 4); the turns within a case stay sequential
    npm run eval -- --keep                 # keep the scratch worktree to look at afterwards

Each case runs in a scratch worktree of its pinned commit with the skill installed the way a team installs it (`learn-code install --repo`), `learn-code` on PATH, and only project settings loaded (`--setting-sources project`, no MCP servers). Cases run concurrently and each prints as soon as it ends; `git worktree add` and `remove` on a clone shared by several cases are serialized. The learner's turns go through `claude -p` one after another in one session. The agent may read, search, and run `learn-code`, `git` and `gh`; it cannot edit files. Each reply is graded from the transcript by [grade.mjs](grade.mjs), with no model judging another. Transcripts and replies are saved to `~/.learn-code/evals/<model>/<id>/`, so two models can run at once.

A clone is found by its `origin` remote (owner/name) in `~/StudioProjects`, `~/projects`, `~/code`, `~/src`, `~/dev`, `~/work`, `~/repos`, your home folder, and their direct children. Nothing is fetched; a clone without the commit is skipped. The clone's installed dependencies (`node_modules` and a top-level `.venv` or `venv`, linked) and `local.properties` (an Android SDK path, copied) are brought into the case's worktree, as a teammate's checkout would have them; install dependencies in the clone once for cases that run tests.

**Cases anyone can run** are on public repositories: `jd/tenacity` (the `tenacity-*` cases) and `pingdotgg/t3code`. For tenacity:

    git clone https://github.com/jd/tenacity ~/code/tenacity && cd ~/code/tenacity
    git checkout 72a0d432ffbd14ef7f5d8d41798a3c296db53cfd
    python3 -m venv .venv && .venv/bin/pip install -e '.[test]'
    cd - && npm run eval -- --only tenacity-fence,tenacity-who-asyncio,tenacity-break-it

## A case

    { "id": "tenacity-fence",                      // short, unique, kebab-case
      "repo": "jd/tenacity",                       // owner/name of the origin remote
      "commit": "<full sha>",
      "why": "the fact a person checked, and the miss it guards against",
      "turns": [{ "say": "what the learner types",
                  "expect": { "ran": ["regex a Bash command must match"], "notRan": ["regex none may match"],
                              "ranSoFar": ["regex a command in this turn or an earlier one must match"],
                              "receipts": 2,          // at least this many path:line receipts that exist
                              "asks": true,           // the reply ends by asking the learner something
                              "maxWords": 400,        // ask first, explain after
                              "mentions": ["regex, case-insensitive"] } }] }

Every turn also fails on a receipt that does not exist (a file that is not there, a line past its end), and every case fails if the worktree changed. Pin facts a person verified, not what an agent said that day.

## Where cases come from

Every miss recorded with `learn-code feedback add` is a candidate, and so is any session where the agent taught something wrong. See the maintainer loop in [AGENTS.md](../AGENTS.md).
