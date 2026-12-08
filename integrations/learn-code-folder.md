<!-- learn-code: managed by `learn-code install`; running it again replaces this file. Delete this line to keep your own edits. -->
# .learn-code

Shared evidence for learning this codebase, made by the `learn-code` command from git, grep and the repository's own tests. The one exception is `areas.json`: an agent writes it, and the command checks every path in it against the commit before saving. Commit this folder: it is for the whole team.

| Path | What it is | Made by | Kept honest by |
|---|---|---|---|
| `map.md` | what git knows about the repo: the team's guides, the build and CI files, the files that change most, who knows what. Its first line names the commit it was built from. | `learn-code map --write` | running it again |
| `areas.json` | the repository's areas, what each does, where it lives and how they connect, with the commit they were written at. | the agent, saved with `learn-code areas set` (every path checked against the commit) | writing them again when the code moves; `learn-code areas` says when the checkout is ahead |
| `why/*.md` | rationale cards: why some lines are the way they are, with receipts. Each is pinned to a file, a line range, a hash of those lines and a commit. | `learn-code why <file>:<lines> --card <file>` | `learn-code why` flags a card whose lines changed |
| `bank/*.json` | a question bank: question, answer, a command that checks the answer, the lines it is about (with a hash), the commit, and when the check last passed. | `learn-code bank add` (refused unless the check passes) | `learn-code bank check`, which re-pins moved lines and flags or retires questions whose lines changed |

**Personal, never here:** each learner's answers, confidence, review schedule, area ratings, drills and saved questions live in `~/.learn-code/progress/`, keyed by this repository and `git config user.name`. Nothing about how a person did is committed.
