# Debugging

Beginners and experienced people in a new system both lack a method more than they lack facts. Teach the method on real failures from this repo.

## The hypothesis log

At every step the learner writes one line before acting:

    hypothesis -> evidence that would confirm or kill it -> what we saw

Critique the hypotheses, not just the final answer: too broad, not testable, or ignoring evidence already on screen. Reward good search moves (grep the error string, follow the call, bisect, reproduce smaller). "What we saw" comes from running something: a test, or `learn-code trace "<test command>" --probe '<file>:<line>=<a print of the values the hypothesis is about>'`. Never from what the code probably does.

## Read the error

Take a real stack trace or error from this repo: a failing test, a CI log, incident notes, or one you trigger with `learn-code trace "<test command>" --edit '<file>:<line>=<a throw in the file's language>'`. The learner names the failing frame, the likely cause and the next check before you say anything.

## Bug hunt and on-call drill

1. Start from a realistic signal drawn from a real failure path. Read the area for its error handling: the warning and error log messages, the metrics and analytics events it sends, the handlers that swallow an error or only log it, and the calls to the network, a database or a queue. Give the learner a log line or alert from it, with no hint of the cause.
2. The learner says what they would check first and why. Answer only what that check would show: make the dependency fail with `--edit`, print the values with `--probe`, and report what the run printed (a log line, a value, a failing test).
3. Continue until they name the cause in the code and a safe mitigation. For on-call, grade diagnosis and mitigation separately.
4. Debrief: the fastest path, the wasted checks, and the signal that would have pointed there sooner. A swallowed error on the path is worth naming: nobody would have been paged.

## Done when

The learner has found the cause line with a written log of hypotheses, and can say which check would have found it fastest.
