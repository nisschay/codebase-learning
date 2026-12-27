# Practise on a bug

Keep the learner-facing exercise under 200 words. Give only the symptom, practice folder and test command before waiting. Use the requested source. Keep the answer, commit title and diff out of the prompt to the learner.

## A historical bug in their project

Find a focused bug fix in local history with a behavior test. Read the first-parent diff privately. Choose only changed test or fixture files, never the implementation. Avoid tests that fail only because an import, symbol or dependency is missing. Use the project's narrow test command.

    learn-code drill replay "<command>" --fix <sha> --test-file <path>

Repeat --test-file when needed. The command checks the fixed version, then tests a copy of the parent with those test changes. Inspect the failure for the intended symptom. If setup failed, choose a better case. Give the learner the working copy, the test command and a user-visible symptom. Stop. From the original repository use `learn-code drill check <id>` after their edit, then `learn-code drill reveal <id>` on request. Review their reasoning, not textual similarity. The original fix may cover more cases. Keep the copy until they ask to clean it.

Without the CLI, use a separate temporary export of the parent with only the selected test changes applied. Verify both sides before handing it over. If you cannot run a valid comparison, offer a reading challenge and label it.

## A public project

Run learn-code practice list to see the shipped library, show <id> for a symptom and setup, then start <id> --repo <clone> to create the verified exercise. Never reveal the implementation before the learner tries.


Use a trusted local clone, or offer to fetch the requested public repository separately. Keep private code out of public exercises. A verified starting point is jd/tenacity PR 645 in a clone with its Python test dependencies. From that clone run:

    learn-code drill replay "python -m pytest -q tests/test_tenacity.py::TestEnabled --junitxml=result.xml" --fix 26f719dc73d3c5612b9c1b8d18a7883837790ad8 --test-file tests/test_tenacity.py

Start with the symptom: a failing function runs repeatedly despite retries being disabled. After the synchronous checks pass, ask which other caller depends on the guarantee. Let them find it. Offer `learn-code practice start retries-off-async --repo .` in a fresh copy before revealing the full historical diff, which includes both repairs. Compare the number of invocations and the caller's exception. A passing check covers only its selected tests. Never reveal just to save progress. For another repository, find and verify its own historical case as above.

## A pattern without a repository

Use one of these small contracts in their preferred language. Present only the scenario and ask for a prediction or a failing test. Use a temporary example with fake inputs for execution. Label it as a constructed example.

- Retry limit. A call succeeds on attempt four. A loop starts with attempt one and stops after a failure when the attempt number exceeds three. The contract promises three total attempts. Ask them to fix the boundary and test a limit of one.
- Cache expiry. A value saved at time 10 is valid for 5 seconds. The cache serves it while the current time is less than or equal to 15. The contract requires a fresh read at 15. Try times 14, 15 and 16.
- Duplicate delivery. A queue sends the same order twice after an acknowledgement is lost. A handler increments a counter for every message. Ask for a test with two deliveries of one ID and a second distinct ID. Then ask what happens if the process restarts.

For a planted bug in a real repository use [break it](break-it.md).
