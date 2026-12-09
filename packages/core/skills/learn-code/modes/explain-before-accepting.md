# Explain before accepting

For a change the learner did not write: an agent's output, a teammate's PR, a patch from the internet. People who use AI to generate code and then explain it keep their skills; people who accept it unread lose them, most of all at debugging. This branch is the explain step.

## Steps

1. Read the whole diff yourself: `git diff` (uncommitted), `git diff --staged`, `git diff main...HEAD`, `git show <commit>` or `gh pr diff <n>`. Pick the 2 to 4 places where a reader is most likely to be wrong about behaviour: a removed or changed check, a changed condition or default, a feature flag and where it is read, money, auth, data writes, concurrency, error handling, retries; in app code also lifecycle effects, saved state, permissions, navigation and analytics events. When the same rewrite is made in several files, search for a copy of the old form that was left behind: ask whether it was missed.
2. Find the tests that exercise each place (read the test files; search for the changed names).
3. Ask the learner, one at a time, about those places:
   - "Given input X, what does this return?" (pick a real edge case: empty, duplicate, timeout)
   - "Why is this branch here? What breaks without it?"
   - "If `<dependency>` fails here, what does the user see?"
   - "What test would catch a regression in this line?"
4. Check every answer by running it, not by reading harder: `learn-code trace "<the test command>" --probe ...` for the values, `--edit '<file>:<line>=<a throw or error result>'` for "if it fails", and `--edit '<file>:<lines>=<the old code>' --baseline` for "would a test catch a regression". A vague answer is not a right answer; probe until you know.
5. If an answer exposes a real problem in the change (not just a gap in the learner), say so with the receipt and suggest the fix or the missing test. "Reverting this line fails no test" is such a finding.

## Done when

The learner has answered every flagged place correctly in their own words, or the change has been fixed where it was wrong. Then they can accept it. Report: what they understood, what was fixed, what is still untested.
