<!-- learn-code: managed by `learn-code install`; running it again replaces this file. Delete this line to keep your own edits. -->
# .learn-code

Shared evidence for learning this codebase, made by the `learn-code` command from git, grep and the repository's own tests (no model writes these files). Commit this folder: it is for the whole team.

| Path | What it is | Made by | Kept honest by |
|---|---|---|---|
| `map.md` | what git knows about the repo: the team's guides, the build and CI files, the files that change most, who knows what. Its first line names the commit it was built from. | `learn-code map --write` | running it again; the optional CI job |
| `why/*.md` | rationale cards: why some lines are the way they are, with receipts. Each is pinned to a file, a line range, a hash of those lines and a commit. | `learn-code why <file>:<lines> --card <file>` | `learn-code why` flags a card whose lines changed |
| `bank/*.json` | a question bank: question, answer, a command that checks the answer, the lines it is about (with a hash), the commit, and when the check last passed. | `learn-code bank add` (refused unless the check passes) | `learn-code bank check`, which re-pins moved lines and flags or retires questions whose lines changed |

**Personal, never here:** each learner's answers, confidence and review schedule live in `~/.learn-code/progress/`, keyed by this repository and `git config user.name`. Nothing about how a person did is committed.

To keep `map.md` and the bank fresh automatically, see `integrations/ci/learn-code.yml` in the learn-code repository: an example GitHub Actions job, not installed for you.
