# Two ways to read a change

## Would you accept this edit?

Try [the first exercise](practice.md) first if you want to solve it without hints.

Imagine your AI assistant suggests removing three lines that look redundant. A successful call still works. What happens when the function throws an error and retries are off?

Recreate the suggestion in a **new** folder. Start in a parent directory where you want to keep this example. Use Python 3.12 or newer.

```sh
git clone https://github.com/jd/tenacity.git tenacity-review && cd tenacity-review
```

From inside the new clone, run the following commands. The restore step replaces just the implementation with its previous version and keeps the new tests.

```sh
git switch --detach 26f719dc73d3c5612b9c1b8d18a7883837790ad8
python3 -m venv .venv
.venv/bin/python -m pip install pytest tornado trio pytest-asyncio typeguard
git restore --source=HEAD^ --worktree -- tenacity/__init__.py
git diff
learn-code trace "python -m pytest -q tests/test_tenacity.py::TestEnabled" --ref HEAD
learn-code trace "python -m pytest -q tests/test_tenacity.py::TestEnabled" --working
```

<details>
<summary>See the result and the review decision</summary>

**Keep the three lines.** All eight tests passed on the commit. With the proposed edit, seven passed and one failed. The caller got a retry error even though retries were disabled.

The [test](https://github.com/jd/tenacity/blob/26f719dc73d3c5612b9c1b8d18a7883837790ad8/tests/test_tenacity.py#L1749-L1756) expects one call and the original error. The [three lines](https://github.com/jd/tenacity/blob/26f719dc73d3c5612b9c1b8d18a7883837790ad8/tenacity/__init__.py#L541-L544) send the call straight to the function before retrying starts. A successful first call hides the difference.

</details>

## Follow the video feature across three PRs

Suppose you want to make a short demo. Which change controls the length, and which one keeps labels inside their cards?

1. [PR #6](https://github.com/nisschay/codebase-learning/pull/6) moves video into an optional package. Its [entry point](https://github.com/nisschay/codebase-learning/blob/52b7dc89c6dfecdeb46116ac9f6fd25c6be947b3/packages/media/bin/learn-code-media.mjs#L4-L11) handles a new lesson, a saved video and the setup check. You can install the teaching tools alone.
2. [PR #7](https://github.com/nisschay/codebase-learning/pull/7) fixes labels in the player. The [browser test](https://github.com/nisschay/codebase-learning/blob/03d7998bd3f9ee062bfc9b3c154bdc21664e47c4/test/player.test.mjs#L33-L42) measures the gap from the card edges and checks that text below the label does not overlap it.
3. [PR #8](https://github.com/nisschay/codebase-learning/pull/8) adds the [short video setting](https://github.com/nisschay/codebase-learning/blob/9a3795f93ab25fde9d6eb7d5efc95c05bfa344bd/packages/media/src/learning.mjs#L37-L41). It asks for five or six scenes with short narration. The spoken words and pauses determine the final length.

Try explaining which file you would check if a 60-second video had a clipped label. Then switch the symptom to a perfectly aligned video that ran twice as long as expected.
