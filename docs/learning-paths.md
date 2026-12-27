# Learn to change a codebase

Start from one behavior you want to change. Predict what will happen, check the code and try a second case without hints. Ask for a direct explanation whenever you want to skip practice.

## Try a pinned example

From this repository, point the command at an existing clone with the pinned commit. The first example is [Tenacity](https://github.com/jd/tenacity) at `72a0d43`. The second is [T3 Code](https://github.com/pingdotgg/t3code) at `29426f3`. You can use either example independently. Reading a lesson needs no application dependencies.

```sh
learn-code walkthrough start packages/core/library/retry-budget.json --repo tenacity=/path/to/tenacity
learn-code walkthrough start packages/core/library/background-wait.json --repo t3code=/path/to/t3code
```

Use the lesson ID printed by the command. Make a prediction before running `learn-code walkthrough next <id>`. You get an explanation, one engineering principle and source locations. Use `learn-code walkthrough show <id>` to return to the question. The final task leaves the solution to you.

- **Retry budget.** Compare a wait that fits with a wait that ends exactly at the deadline. Find a test that would fail if the decision ignored the planned wait.
- **Background wait.** Follow a failure from a service to a handler. Locate the point where the test replaces a real dependency. Predict the outcome for a partial match.

## Use your own change

1. Ask the agent to teach one behavior through a user action. Get an entry point, a state owner, a visible effect and one decisive test. On a team with a saved area map, use `learn-code areas` to see IDs and `learn-code areas --focus <id>` for the nearest connections.
2. Try `learn-code review --predict --working`. Include each relevant new file with `--include <path>`. The output lists changed paths. Name a caller outside the diff and a test that would expose a mistake. Use the printed command to reveal exactly that version.
3. For a decision you might change, run `learn-code why <file>:<line>`. Compare the recorded motivation with a baseline experiment. A failing test establishes a current consequence. History can explain why the author made that choice.
4. Ask for another caller or an unseen failure. Run `learn-code progress revisit` next time. A revealed answer and a passing check are tracked separately. Ask to save a personal note only when it helps.

## Share or update a lesson

Ask the agent for a [plan](../packages/core/skills/learn-code/modes/multi-repo.md) with pinned repositories. Check the question, explanation, principle, challenge and citations for private details. Both exports include answers. Neither includes repository directories or personal progress.

```sh
learn-code walkthrough changes <id>
learn-code walkthrough export <id> --out onboarding.json
learn-code walkthrough export <id> --out onboarding.html
learn-code walkthrough start onboarding.json --repo client=/local/client --repo server=/local/server
```

Use one binding per repository named in the plan. Teammates start at the first question. The change report flags steps whose cited files changed or disappeared. It compares committed trees. Review uncited dependencies and local edits separately. Start a revised lesson as a new plan to keep the historical explanation reproducible.

For a pull request, prepare an artifact with the exact reviewed head. Check the proposed upload before using --publish.

```sh
learn-code artifact --pr <url> --file onboarding.html --commit <reviewed-sha>
```

## Turn a short step into a video

With the optional media package, check the step, then repeat without --check-only to render.

```sh
learn-code-media motion packages/core/library/retry-budget.json --lesson-step 2 --repo /path/to/tenacity --check-only
```

Use short, spoken sentences. The video displays the first contiguous group of cited lines, up to twelve, at the pinned revision. Keep each video step in one repository. A final step can include the unanswered challenge. For longer text, several code cards or custom timing, use an [authored motion spec](../packages/media/motion/README.md).
