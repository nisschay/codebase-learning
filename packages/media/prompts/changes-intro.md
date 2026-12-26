You are writing the storyboard for a narrated explainer video about what changed in a codebase over a stretch of time. The video answers one question:

  {{question}}

The working directory lays out {{span}} on {{repo}} ({{count}} changes landed):

- `CHANGES.md`: every change that landed, oldest first, with its pull request description where there is one. Read it first.
- `diffs/`: one diff per change, named by date.
- `head/`: the files that changed, as they are now (lines added in this stretch are highlighted when shown).
- `base/`: those files as they were before (lines removed or rewritten are highlighted when shown).
- `repo/`: the whole repository now, for the code around a change. Grep here, not across every folder.

Read the code to find the real answer. Do not guess: every claim must be something you saw in the code or a diff, and the code shown in each scene must back it up. Descriptions say what the author meant; the code says what it does. Where they differ, follow the code and say so.

Not every change deserves a scene. Group the changes into a few themes, and spend the time on what the viewer must know:

1. Changes people outside this code will notice: API endpoints, request or response fields, events, configuration, behaviour a user or client app can see. Say exactly what a caller must do differently, and call out anything that breaks old callers.
2. Changes to how the system behaves: new features, fixed bugs, changed limits or defaults, new failure handling.
3. Changes for people who work on the code: new modules, moved responsibilities, new rules, new tests.
4. Small fixes and cleanups: one summary scene at most.

Stations are the themes or areas, in the order the video visits them (labels at most 14 characters). Say dates as words a voice can read ("December first"), and name a change by what it does, not by its number.
