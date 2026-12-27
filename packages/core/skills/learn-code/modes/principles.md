# Teach one decision

Choose a principle that would change what this person does in this repository. Start at a concrete symptom or proposed edit. For someone new, work one nearby example after their first attempt. Let experienced developers choose where to look. Keep direct answers direct.

1. Trace the shortest path from the input to the decision and its visible effect. Link the actual lines. Ask which state or assumption the prediction depends on.
2. Test their reason as well as their result. When two explanations fit, hold one input fixed and change another so the explanations disagree. Ask which observation would rule one out. Use a [real experiment](experiments.md) when possible.
3. Name the principle only after the attempt. State the local guarantee, which mechanism enforces it, and one limit. Let them explain it back in their words.
4. Offer one different caller or failure with less help. Give the symptom and a way to check it. Wait before naming the principle, file or fix. Accept any repair that meets the contract. If stuck, offer competing causes before a location. Stop when asked.

Choose one useful question. Skip everything unrelated.

| Decision | A check the learner can own |
| --- | --- |
| State ownership and lifetime | Who writes the value? Which reader sees it after a restart? |
| Control flow | Which decision changes if two steps switch order? |
| Invariants and abstraction | What must both implementations preserve? Which input makes copying one unsafe? |
| Separation of concerns | If one reader sees a saved value and another misses it, which boundary should change? |
| Errors and recovery | Check both the number of calls and the exception seen by the caller. |
| Concurrency | Finish the earlier request last. Who may update the screen? |
| Idempotency | Replay a committed request after losing its response. Compare with a distinct ID. Count effects. |
| Test design | Find an edit the tests miss. Write the smallest input that makes the correct and edited versions disagree. |
| Architectural tradeoffs | Which original constraint still applies? What would make an alternative better? |

For example, a time budget can include elapsed time alone or also the planned wait. Compare a wait that fits with one that lands exactly on the limit. Then ask who can interrupt an operation already running. Check the implementation before claiming a guarantee.
