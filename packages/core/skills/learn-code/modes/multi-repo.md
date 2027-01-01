# Follow a feature across repositories

Ask which local repositories belong to the feature when their paths are unknown. Read each repository's instructions and record its full HEAD SHA. Follow one input from the sender to the receiving handler. Verify method, route, field names, serialization and error handling on both sides. Similar names alone do not prove a connection.

In Teach, ask one prediction at each meaningful boundary and wait. After the answer, show the relevant source links, check the prediction and ask what a timeout or duplicate would do. In Explain, give the path directly. Do not claim a distributed run from two isolated unit tests.

For existing examples, the learn-code package ships `library/retry-budget.json` (Tenacity) and `library/background-wait.json` (T3 Code). Bind the named repository to its trusted local clone with `--repo name=path`.

For a new resumable lesson, author a JSON plan in the personal learning folder. Never include secrets. Use this shape.

```json
{
  "title": "Follow one message",
  "challenge": "Locate a second sender. What happens if the response is lost?",
  "repositories": [
    { "name": "client", "path": "/absolute/client", "commit": "<full SHA>" },
    { "name": "server", "path": "/absolute/server", "commit": "<full SHA>" }
  ],
  "steps": [
    {
      "question": "What does this call send?",
      "principle": "A sender can verify what it sent. Only the receiver can confirm what it stored.",
      "explanation": "Explain the verified payload and the next handler.",
      "receipts": [{ "repository": "client", "file": "src/send.js", "line": 12 }]
    }
  ]
}
```

Run learn-code walkthrough start <plan.json>. It validates every source receipt at its pinned commit and shows only the first question. After the learner answers, run learn-code walkthrough next <id> to reveal that explanation and ask the next question. Use show <id> to resume. Never advance without their answer or request. The tool checks locations, while you check that explanations and the connection are correct.

Run narrow tests separately in each trusted repository with learn-code trace --repo <path> --ref <SHA>. Show any missing service or integration setup as unverified. If no CLI is available, keep the same question-and-answer sequence in chat and save opt-in notes in personal Markdown.

When asked to share a completed lesson, run learn-code walkthrough export <id> --out <lesson.html>. It omits local repository paths and personal progress. Inspect the authored text for private details before sharing. The file opens offline and the recipient can predict and reveal each step. Answers are included in the file.

## Return or share

For a team onboarding path, use one verified behavior, named repositories and one decision per step. Add an optional principle after the explanation and finish with a new challenge. A path can cover one repository. Use `learn-code walkthrough changes <id>` before resuming. Inspect changed receipts and the callers and tests around them. A changed file is a reason to recheck. An unchanged file cannot establish unchanged behavior. Keep the pinned original and start a revised plan separately.

Export a reusable team plan with `learn-code walkthrough export <id> --out lesson.json`. Inspect authored text before sharing. Each teammate starts with `learn-code walkthrough start lesson.json --repo client=/local/client --repo server=/local/server` and their own progress. For a PR export HTML and follow [the artifact guide](videos-and-reading-pages.md). Never publish automatically.
