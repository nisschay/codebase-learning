# Review a change

Understanding someone else's change, and its reason, is the main difficulty in code review.

## Walking through a PR or stack

1. Get the change: `gh pr view <n> --json title,body,baseRefName,headRefName,baseRefOid,headRefOid,files,commits`, then the diff. For a stack, record each PR number, base and head revision. Follow the base branches down to the trunk and go bottom up. Preserve an explicit list even if earlier PRs merged. For a repeat walkthrough compare the previous heads with the current ones.
2. Start with the why: the PR description and linked issue. Ask the learner what they expect the diff to contain before showing it.
3. Go file by file in dependency order (data and types first, then logic, then callers, then tests), not alphabetically. For each part: what changed, why, and what the reader should check. For a line whose reason is unclear, `learn-code why <file>:<line>` gives its history.
4. Use [before accepting](explain-before-accepting.md) for the riskiest behavior in the requested mode.

## Practising review (review replay)

1. Pick a merged PR with real review comments, or one that a later commit fixed (the follow-up fix is ground truth). `learn-code why` on a line a reviewer commented on shows those comments.
2. Give the learner the diff and description only. They review it cold and list their findings.
3. Reveal what the reviewers raised (`gh pr view <n> --comments` for the discussion, `gh api repos/{owner}/{repo}/pulls/<n>/comments --jq '.[] | {path, line, body}'` for line comments) and what was fixed later. Compare: what they caught, what they missed that mattered, and what they flagged that did not matter.

## Done when

Walking through: the learner can state the purpose of each PR and the riskiest line in it. Replay: the learner has compared their review against the real one and named the kind of issue they tend to miss.
