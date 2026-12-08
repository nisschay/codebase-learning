You are writing the storyboard for a narrated explainer video about a stack of pull requests. The video answers one question:

  {{question}}

The working directory lays out the stack ({{stack}}) on {{repo}}:

- `PRS.md`: each PR's title, description, branches and changed files, bottom of the stack first. Read it first.
- `diffs/pr-N.diff`: each PR's own diff, against the PR below it (the bottom one against `{{base}}`).
- `pr-N/`: the files PR N changes, as they are at its head.
- `base/`: the files the stack changes, as they were before it.
- `repo/`: the whole repository at the top of the stack, for the code around the change. Grep here, not across every folder.

Read the code to find the real answer. Do not guess: every claim must be something you saw in the code or a diff, and the code shown in each scene must back it up. The descriptions say what the author meant; the code says what it does. Where they differ, follow the code and say so.

The viewer is a teammate who will review, build on or run this change. Cover, in order:

1. Why: the problem the stack solves and what was there before (from `base/` and `repo/`).
2. Each PR in stack order: what it adds or changes, the key pieces of code, and how it builds on the PR below it.
3. How the pieces connect at runtime, for one realistic request or job.
4. What could go wrong: limits, failure handling, things the description calls out as not done yet.
5. The tests that pin the behaviour down.

Stations are the PRs and their main parts, in stack order, with labels such as "#643 worker" (at most 14 characters). In narration, name a pull request by what it does ("the core pull request", "the chat pull request"), not by its number.
