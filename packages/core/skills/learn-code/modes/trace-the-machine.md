# Follow one input

Start with a specific user action, request ID or test input. Read the entry point and follow it to the visible result. Across repositories, confirm the client call and server route match. Stop at an unavailable boundary and say what evidence is missing.

When explaining or after the first prediction, show a short ordered path with clickable file and line links. For each important handoff give the input, state change, owner of the state, and output. Distinguish reading the code from observing a run. Skip familiar steps. Where order matters, include an annotated sequence diagram if useful.

In Teach, pause at one consequential decision. Ask what survives a timeout, duplicate request, cancellation or restart. When runtime proof is requested, run learn-code trace before replying. Use the approved scratch command even if a direct test runner needs approval. Verify with [an experiment](experiments.md) using two or three probes in the same run. Show the actual values beside the prediction. In Explain, give the result directly.

To teach a general pattern, name it, point to its implementation and explain which problem it solves. Compare a familiar alternative, identify where the analogy breaks, and try a new example in a sibling path. If the project has no such example, say so. Label any constructed example clearly.
