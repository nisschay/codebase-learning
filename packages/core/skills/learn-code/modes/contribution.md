# First independent contribution

Choose a narrow, observable problem together. Respect the user's chosen issue. If no issue was named, inspect the current code and tests. Distinguish a verified defect from a proposed enhancement or historical practice problem. Never invent a current bug. Check the project's contribution rules.

1. Keep the handoff under 160 words. Give one symptom, up to three acceptance criteria including a behavior to preserve, and one runnable test command. Skip the investigation log, result tables and implementation advice. Stop and let the learner investigate.
2. Let them locate the decision, write a focused failing test and implement the change. Give a single hint on request. If they ask you to implement it, switch to ordinary assistance and treat it as assisted work.
3. Review their actual working diff and new files. With a trusted repository and commands, verify the change from its root.

    learn-code contribute "<reproduction>" --failure "<specific assertion or failing test>" --regression "<separate check>" --test-file <changed-test> --include <untracked-test>

Repeat --test-file for every new or changed test or fixture needed to reproduce the failure on HEAD. Omit it for unchanged tests. Use --include once for each relevant new untracked file, including implementation files. Inspect what will run first. Never include secrets. Use a failing test that returns a failure status (1 through 125) and emits a distinctive diagnostic. Missing dependencies, compilation failures and unrelated output do not establish the intended bug. Review whether the selected tests faithfully check the contract and are independent of implementation details.

4. Ask what could still go wrong. Run project checks, explain limitations and draft a short change description. Leave commit, push and PR creation to an explicit request. If the repair is already committed, compare the two revisions with [review and trace](explain-before-accepting.md). Without the CLI use separate scratch copies and report which evidence is missing.
