# Learn one engineering decision at a time

Start in a repository you trust. Ask the teaching agent to pick a real behavior, wait for a prediction and check it against the implementation.

> Teach me what happens when two requests finish in reverse order. Use my saved practice to choose how much help to give. Let me find the deciding code.

For a direct answer, say “just explain it”. For a diagnosis, ask the agent to compare what you predicted with the result and identify the smallest assumption that failed. A correct answer with an uncertain reason is worth testing on a second input.

## Choose a topic

```sh
learn-code curriculum
learn-code curriculum concurrency
learn-code progress diagnose
learn-code progress next --principle concurrency
```

The curriculum offers an investigation, a tradeoff and a follow-up for each topic. The agent finds a matching path in your checkout. The CLI does not inspect source to infer how your project works.

| Topic | What to investigate |
| --- | --- |
| state | Which writer owns the value after a restart? |
| abstraction | Which observable guarantees survive a change of implementation? |
| separation | Which rules must hold at every entry point? |
| dependencies | Can the caller handle a provider failure? |
| concurrency | Who can still write after cancellation? |
| retries | Can a second delivery duplicate a durable effect? |
| errors | Which failure reaches the caller if cleanup also fails? |
| caching | Can an old response refill an invalidated cache? |
| performance | Does doubling input double the work? |
| testing | Which change would make the test fail? |

## Record a result and come back

You control what gets saved. Give the same problem the same short label each time. Leave code, secrets and answers out. The agent records an assessment only when asked. Drill checks and reveals retain their existing separate history.

```sh
learn-code progress assess concurrency --task "reverse completion order" --outcome assisted
learn-code progress revisit
learn-code progress next
```

| Reported outcome | What happened | Suggested next step | First review |
| --- | --- | --- | --- |
| missed | Wrong or unresolved prediction | Work a related example and change one input | 1 day |
| assisted | Reached the answer with help | Give a hint only when asked | 3 days |
| independent | Explained the behavior and devised a check before help | Try another caller without hints | 7 days |

Two different tasks in a run of independent outcomes lead to a contribution invitation. Revision uses a separate rule. A new independent task on or after the due date extends a seven-day interval to 14 days, then to 30 days. Early repetitions cannot advance that interval. A miss or assisted result shortens it again. These are scheduling defaults, not measures of aptitude.

The queue is local. It sends no notifications. Dates use UTC. Use `--date YYYY-MM-DD` to enter an earlier attempt in chronological order for its topic. The recorded revision is the checkout at entry time. If the revision changes, verify the current code before reusing an example. The CLI trusts the label and outcome. It cannot determine whether two descriptions represent different tasks or whether help was given.

## Make an independent contribution

Ask the agent for a symptom, acceptance criteria and a check. Decide what to change yourself. For a bug fix, write a test that reproduces the reported failure and identify another behavior that must keep working. Inspect your diff, including new files, before running trusted commands.

For example, in a project with shell tests, a new reproduction might print `FAIL stale response` and exit 1 when an old reply wins. With a tracked implementation change and one new test, run the following from the repository root.

```sh
learn-code contribute "sh tests/reverse.sh" --failure "FAIL stale response" \
  --test-file tests/reverse.sh --include tests/reverse.sh \
  --regression "sh tests/single.sh"
```

1. On HEAD with only the selected test changes, require exit 1 and the literal failure text.
2. On clean HEAD, require the separate regression command to pass.
3. On the working snapshot, require both commands to pass in separate fresh copies.

Omit `--test-file` for an unchanged test. Repeat it for each changed test or fixture needed on HEAD. Tracked working changes are captured automatically. Use `--include` once for each relevant untracked file. The command creates local Git objects and disposable worktrees. Dependencies and environment variables may be shared. Never use a command that can affect production or real credentials.

Read the output and confirm that the failure describes the intended behavior. An exit code and matching text cannot establish that the test is good. The tool does not score the learner, stage changes or publish a PR. For a wider check, run the project's full suite and explain which cases it still misses.
