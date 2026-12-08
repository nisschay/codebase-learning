## Real runs

This style shows what the code really does when it runs. The working directory is a git checkout of the commit with its dependencies installed. Besides reading, you can run two commands (`--help` on either explains it):

- `learn-code trace "<test command>" --probe '<file>:<line>=<code>'` runs the repo's own tests in a throwaway copy with a print you write, in the file's language, inserted before that line. Start what it prints with `@@LC@@`.
- `learn-code trace "<test command>" --edit '<file>:<start>-<end>=' --baseline` deletes those lines and runs the tests as committed and without them. Always pass `--baseline` with `--edit`: the committed run's time then bounds the changed one, so lines whose deletion loops forever are stopped within seconds instead of minutes. A hang is a finding (those lines end a loop or a wait); say so in `after`, e.g. "hung, stopped".
- `learn-code why <file>:<line>` shows the commits and pull requests behind lines, when the reason for them matters.

How to run well:

- Read the build files, package scripts or CI first and use the exact command they run tests with, narrowed to one test file or test name; use `--cwd <folder>` when it runs from a package folder. Do not guess a runner: exit code 127 means the command does not exist here.
- A probe that never printed while the tests passed was hidden by the runner: add the runner's flag that shows passing tests' output, or make the probe throw with the values in its message.
- Runs take seconds to minutes. Give each Bash call a timeout of 600000 ms, and plan a few runs, not dozens.
- Every run ends with `This run is logged as tN`. A scene that shows a run cites that id as `visual.trace`, and the checks compare the scene with the log: show only what the run really printed or did.

The two visuals that show a run (both are teaching scenes that show code):

- `values`: what probes printed. `trace`, `run` (which run in plain words, up to 60 characters), `items` [{label: what it is in plain words, probe: its number in the run's report, hit: which time it printed (the #n in the report), cue}]. The video shows that printed line, read from the log; you never type a value. So that one probe is one thing, each probe prints one short value, `@@LC@@ name=<value>`; to see several values at one line, add several probes there. When a later scene shows the same probe of the same run at another #n and it printed something else, the video shows the old value struck out next to the new one. Its code is where the probes were; their lines show as breakpoints.
- `verdict`: what deleting lines did. `trace`, `run`, `before` and `after` (the test counts as the output says them, e.g. 288 passed, 1 failed; numbers, not "all passed"), `fails` (true when the deletion made tests fail), `failing` (up to 3 test names that failed only without the lines, whole as the run printed them, up to 100 characters each), `verdict` (the takeaway, up to 60 characters), and `beforeCue`, `afterCue`, `verdictCue`. Its code: the deleted lines exactly, as a range with `"cut": true`, optionally followed by the test that pins them.
