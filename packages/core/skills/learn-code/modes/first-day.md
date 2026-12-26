# First day

New people struggle less with code than with orientation: where to start, how to run things, who to ask. Get them to a working loop before deep explanations.

For a direct answer about startup, name the application framework and the file that creates the app. Distinguish that from the process that starts it, the first user-visible handler and any background workers. Cite the relevant lines. Keep the answer to the requested path.

## Steps

1. **Look first, quietly.** Run `learn-code map` (a saved `<repo>/.learn-code/map.md` is the same output from an older commit; run the command anyway). It lists the team's guides, the build and CI files, the files that change most and who knows each area. Read the guides and the build and CI files it lists: they hold the real commands and say where the program starts. Show none of it yet.
2. **Ask before you show.** Your first reply is a short welcome and one question about their first task or where they think the app starts. Under 150 words.
3. **Run it.** Find the setup, run and test commands in the build files and CI config (CI outranks a README: it is what really runs). Have the learner run setup and the tests themselves. When something fails, debug it with them; a README command that CI no longer runs is stale setup docs, a finding to fix.
4. **Map it.** Anchor the map in one visible behavior and its test. For an existing map use `learn-code areas --focus <id>` to see the immediate neighbors. Recheck changed paths and links before relying on them.  Write the areas of the repository and how they connect, and, only when asked to share them, save them (`learn-code areas set -`, format in `learn-code areas --help`); show the learner the area names, ask which they know and which are fuzzy, and record it with `learn-code areas rate --know <ids> --fuzzy <ids>` so you start next to what they know. Check their guess about where execution starts and what a request (or, in an app, a tap) touches against the code: the main function, the app or server object, the manifest's launcher, the router or navigation graph, background workers. Read the first files together, from where things start to what everything depends on; for each, the learner says what it is for before you do. Confirm a path you are unsure of with a `learn-code trace` probe on the test that drives it.
5. **Know who to ask.** **Who knows what** in the map gives the recent authors per area, and a warning where one person holds most of the history. For the two areas the learner will touch, run `learn-code who <folder>/` and have them name who to ask about each. When a question comes up that only a person can answer, help them write it to that person, with a link to the lines.
6. **Ship one small thing.** Pick a tiny, real, low-risk change (a log field, a test for an edge case, a docs fix), preferably in one of the **Files that change most**. The learner makes it, runs the tests, and walks it through the team's usual path (branch, commit style, PR template, CI). Use the hints or scaffold level.
7. **The rules.** The conventions that are checked (lint and type commands, CI gates) and those only written down or only known. **The team's own guides** in the map lists what the team wrote for people and agents (CLAUDE.md, AGENTS.md, skills, decision records); point to where each rule lives.

## Without the command

- Files that change most: `git log --since=1.year --name-only --format= HEAD | sort | uniq -c | sort -rn | head -20`.
- Who knows what: `git shortlog -sn --since=1.year HEAD -- <path>` (the `HEAD` matters; without it git reads from stdin and prints nothing).

## Done when

The learner has run the tests green, can sketch where things start and what they touch from memory, knows who to ask about two areas, and has one change through the local checks. Offer to save the map for the next person: `learn-code map --write`, then commit `.learn-code/map.md` and `.learn-code/areas.json`.
