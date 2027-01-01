# Why is it like this

"Why is it written this way?" is the question developers most often give up on, and the people who knew have often moved on. The answer lives in history, and the proof lives in what breaks.

## Steps

1. Have the learner guess first: why might this line, guard or special case exist?
2. Dig for the rationale: `learn-code why <file>:<start>-<end> --names <the function or constant it belongs to>`. It follows the lines through renames with `git log -L`, then gives each commit's message, its PR description, discussion and line review comments, linked issues and ticket keys, the repo's own docs that name the file or those names (decision records, guides, agent instructions), who wrote and reviewed it, and any rationale card already saved. Look for an explicit reason in subjects, bodies, reviews and docs. If none states it, say what remains unknown. Then find who would know: `learn-code who <file>:<start>-<end>` ranks the people still active who wrote or reviewed that code; help the learner write the question to the first one, and their answer can become the card. Read the tests that exercise the lines yourself.
3. Write a **rationale card** with the learner, every line with a receipt:
   - what problem it solved, with the commit or PR as the receipt
   - what was there before, and what was tried
   - what it guards against today, and whether a test covers that
   - who knows it best (from the output)
   - confidence: **is** (history says so) or **appears** (inferred)

   Only if asked to share, save it for the team: `learn-code why <file>:<start>-<end> --card card.md` (or `--card -` from stdin). It is pinned to the lines and flagged when they change; commit `.learn-code/why/`.
4. **Chesterton's fence**, when the learner wants to change or remove it. Run step 2 too if you have not, even when they only asked you to check: a failing test shows *that* the lines matter, the history shows *why*, and the answer needs both. In Teach mode wait for a prediction. In Explain mode proceed directly. First verify the path with a [probe](experiments.md), then remove the lines in a scratch copy and run the tests that cover them, with and without: `learn-code trace "<test command>" --edit '<file>:<start>-<end>=' --baseline`. Replace the lines with whatever keeps the code valid if deleting them would not (an empty body, a `pass`). **The changes make the command fail**: identify the behavior the test protects today. Only attribute the original motivation to documented history. Ask which constraint still holds, compare an alternative, and identify what evidence would justify changing the design. If both runs pass, state which tests ran and whether a probe confirmed the path. Propose a test that would distinguish the two versions. **Inconclusive** (the command already fails as committed): fix or narrow the command first. A build error without the lines means the code needs them to compile at all; teach that from the error.

## Without the command

- `git log -L <start>,<end>:<file>` (or `git log --follow -p -- <file>`) for the commits.
- The PR for each: `gh pr list --search <sha> --state merged`; `gh pr view <n> --comments`; line comments, which `--comments` leaves out: `gh api repos/{owner}/{repo}/pulls/<n>/comments --jq '.[] | {path, line, body}'`.
- The fence: by hand in a [disposable worktree](experiments.md).

## Done when

The learner can say, without looking, what the code guards against and what would break without it, and can distinguish documented intent from a hypothesis.
