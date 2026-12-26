# Break it: a debugging drill

The learner gets a copy of the code with one real bug planted, the symptom a test shows, and nothing else. They find it and fix it. Debugging is learned by debugging, and a bug in code they are learning makes them read that code with a purpose. Nobody, you included, is told which bug was planted until the end, so you cannot give it away.

## Steps

1. **Pick the part and the test.** The part they are learning, and the command that tests it: from the build files and CI, narrowed to that part's tests so a run takes seconds, not minutes.
2. **Write two or three candidate bugs** in that part, each a real mistake a person could make, not a typo:
   - an off-by-one, a flipped comparison, the wrong variable of the same type, a missing `await` or `return`, a swapped argument, a dropped edge case, the wrong default
   - valid code that still builds, so the failure is the behaviour, not a compile error
   - on a line the narrowed tests reach (read them first); a bug no test sees teaches nothing here
   - at the level they asked for. **easy**: the failing test names the function. **medium**: the symptom shows a step or two away from the cause. **hard**: the cause is in another file from the symptom, or only some inputs fail

   Then plant: `learn-code drill plant "<test command>" --bug '<file>:<line>=<code>' --bug '...' --level medium`. It tries them in random order and keeps the first that makes the tests fail only with it, in a copy of the code it prints. Write each `--bug` in the file's own language, with the indentation of the line it replaces.
3. **Hand over the symptom, not the bug.** Tell them where the copy is and what failed, at the level: **easy** gets the failing test names and their messages, **medium** the test names, **hard** only what a user would notice ("retries stop one try early"). Then stop and wait.
4. **Hints climb a ladder, one rung per request**, and the learner always takes the last step:
   0. none: "what does the failing test expect, and what did it get?"
   1. a strategy: reproduce it, read the test, bisect the path the test takes
   2. the area: which part of the flow to look at
   3. the file
   4. the function, or a print to add
   5. the lines, as a question they answer ("what does this comparison do when the attempt number is 3?")
   Count the rungs you gave.
5. **Check their guesses and their fix with the tool**, never by eye: `learn-code drill guess <id> --at <file>:<line>` says whether a line they name is the bug (right lines, right file, or elsewhere); `learn-code drill check <id>` runs the tests in the copy as they changed it and prints their diff. A fix that only passes because it hard-codes the test's value is not a fix; ask what input would still fail.
6. **Reveal and name it.** `learn-code drill reveal <id> --hints <rungs given>` shows the planted change and records the drill in their progress. Then ask them: what kind of bug it was, what symptom pointed to it, and what test would have caught it sooner. Their answers matter more than the time it took.

## Without the command

In a scratch worktree (main skill), apply one bug yourself without telling the learner which file, confirm the narrowed tests fail with it and pass without it, then run the same steps from 3. Keep the bug written down outside the copy.

## Done when

The learner fixed the bug with the tests green, said what kind of bug it was and how the symptom led to it, and the drill is recorded. Offer the next drill a level up, or in a sibling part.
