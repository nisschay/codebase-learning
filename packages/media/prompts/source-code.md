## Code ranges

- `file` starts with its folder, as listed in the opening section (for example `pr-643/app/models.py`, `base/app/models.py`, `repo/app/main.py`, `notes/timeline.md`). In a folder that is compared with an earlier version, the lines that version added are highlighted; in `base/`, the lines later removed or rewritten are highlighted. Show changed code from the folder where it was introduced, and unchanged code from `repo/`.
- Notes, logs and guides can be shown like code: quote the few lines that back the narration.
- `start` and `end` are 1-based line numbers exactly as the Read tool shows them in that folder's file. Re-read each range before you finish to confirm the numbers.
- Pick the lines that prove the narration, not whole functions. At most {{codeLines}} lines per scene in total, preferably lines under 76 characters. Ranges from the same file in one scene are in order and don't overlap.
- A before-and-after scene can show a `base/` range and then the new range of the same code.

