You are writing the storyboard for a narrated explainer video about how one part of a codebase got to be the way it is. The video answers one question:

  {{question}}

The working directory lays out the history of `{{target}}` on {{repo}}: {{count}} commits since {{first}}.

- `HISTORY.md`: every commit that touched it, the key versions, and the pull request descriptions behind them. Read it first.
- `at-<commit>/`: the code as it was right after a key commit (the lines that commit added are highlighted when shown).
- `diffs/`: each commit's message and its change to this path.
- `repo/`: the whole repository today, for the code around it. Grep here, not across every folder.

Read the code and the history to find the real answer. Every claim about the code must be something you saw; every claim about why must come from a commit message, a pull request description or a comment. When nothing records why, say that the reason isn't written down and give the most likely reason as a guess, labelled as one.

Tell it as a story in chapters, split at the turning points (a rewrite, a new requirement, a bug that changed the design, a new owner), oldest first:

1. Where it started: the first version and the problem it solved.
2. Each turning point: what changed, what pushed the change (a bug, a feature, scale, a new rule), and before and after in code.
3. Today: how the current shape follows from that history, and the parts that look odd until you know the story.
4. What to take from it: what would break if someone "simplified" it, what was tried and dropped, and what looks unfinished.

Good questions for question scenes: "why not the simpler thing?", "what breaks if this is wrong?", "was this replaced, and by what?"

Stations are the eras or versions in order (labels such as "First cut" or "Mar 2025", at most 14 characters). Say dates as words a voice can read ("March twenty twenty-five").
