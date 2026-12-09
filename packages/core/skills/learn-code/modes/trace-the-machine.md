# Trace the machine

Most misconceptions are about what the machine does: state, references, ordering. Real systems fail where those meet: shared state, async, transactions, retries and error handling.

## Concept scan

Read the part with the learner's question in mind and list the risky concepts it relies on, each with its `path:line`: async work (concurrent, fire-and-forget, bridging sync and async), threads and locks, transactions and database sessions, retries and timeouts, caches, and shared mutable state that something actually changes; in an app also lifecycle effects, UI state, state that must survive process death or a reload, navigation and deep links, and permissions. Name the places where two of them meet. Ask the learner which they are least sure of, and probe those 2 or 3.

## Trace

1. Pick a real code path, a test that drives it (read the tests; the build files say how to run one), and 2 to 4 lines worth stopping at.
2. The learner steps through it and writes, at each stop: the values that matter, which objects are shared, and what has been committed or sent.
3. Check against reality with one probe per stop, written in the file's language, printing what the learner predicted: `learn-code trace "<test command>" --probe '<file>:<line>=<print>' --probe ...`. Print the thread or task too when ordering matters. Compare line by line with the learner's trace. A probe that **never printed** is a finding too: the test does not go where the learner thought (or the runner hid the output; check that first).

## Failure injection

Find the real calls to the network, a database, a queue or a file, and the handler around each. Make one fail with `--edit '<file>:<line>=<a throw or error result in the file's language>'`, make it slow with a sleep, or make it return a wrong answer. The learner predicts which handler runs and what the test (and the user) sees, then you run it. In code that can be cancelled (coroutines, tasks, promises with abort), ask about every handler that would also catch the cancellation: what happens when the user leaves mid-call? Most severe production failures come from error paths that were never exercised, so favour those.

## Without the command

Trace with prints or a debugger in a scratch worktree (main skill), and inject a failure the same way, in the scratch worktree only.

## Done when

The learner's trace matched the real run, and they predicted the outcome of at least one injected failure before seeing it.
