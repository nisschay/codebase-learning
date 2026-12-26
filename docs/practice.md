# Four bugs to try in Tenacity

Choose one exercise. Each creates its own practice folder. The original repair stays hidden until you ask to see it.

Use a trusted clone of [Tenacity](https://github.com/jd/tenacity) with its test dependencies installed. If starting fresh, use a separate folder and Python 3.12 or newer.

```sh
git clone https://github.com/jd/tenacity.git
cd tenacity
python3 -m venv .venv
.venv/bin/python -m pip install pytest tornado trio pytest-asyncio typeguard
```

Run one of the following commands from the Tenacity clone. The tool checks that the original repair passes and the old code fails the same test.

## 1. Five calls instead of one

A developer switched retries off. A failing function still ran five times. Make it run once and preserve the original error. Normal retries must still work.

```sh
learn-code drill replay "python -m pytest -q tests/test_tenacity.py::TestEnabled --junitxml=result.xml" \
  --fix 26f719dc73d3c5612b9c1b8d18a7883837790ad8 --test-file tests/test_tenacity.py
```

Once the selected checks pass, find another caller that relies on the same guarantee. Try `learn-code practice start retries-off-async` in the original clone before asking for the historical patch. This opens a separate copy with the asynchronous tests. The full historical patch reveals both solutions.

## 2. The missing pause

A retry policy requests a one-second pause. The recorded delay is zero. Make the policy work and keep support for turning waits off.

```sh
learn-code drill replay "python -m pytest -q tests/test_tenacity.py::TestWaitConditions --junitxml=result.xml" \
  --fix b6201eceedfc719e996dcbc3f6c17f21011fb236 --test-file tests/test_tenacity.py
```

## 3. The wrong error

After five attempts, the caller gets a request to try again instead of the original error. Make both failing tests pass. What should a caller see if there was no original error?

```sh
learn-code drill replay "python -m pytest -q tests/test_tenacity.py::TestRetryConditions --junitxml=result.xml" \
  --fix e5179bdab9939a748dc3e88ff21309e12e5361e0 --test-file tests/test_tenacity.py
```

## 4. A delay that crashes

A huge multiplier and a tiny maximum cause an exception while calculating the first delay. Return the configured maximum and preserve the normal behavior for smaller delays.

```sh
learn-code drill replay "python -m pytest -q tests/test_tenacity.py::TestWaitConditions --junitxml=result.xml" \
  --fix c650fb45204635f07910948d5fc59a8c551ffdda --test-file tests/test_tenacity.py
```

## Test your repair

Open the printed practice folder in your editor. Make your change **there**. Keep this terminal in the original clone and use the printed drill ID in place of `d1`.

```sh
learn-code drill check d1
```

A check records your attempt locally and keeps the original answer hidden. Passing means the selected tests passed with an edit. Name one case that would have hidden this bug. When ready, compare your solution with the original.

```sh
learn-code drill reveal d1
```

Keep the copy for as long as you like. Running `learn-code drill clean d1` permanently removes that copy, including your edits.

## Try another project

Ask the skill to find a focused historical fix with a regression test. It needs the commit and its first parent locally. Pass each changed test or fixture with a separate `--test-file`. The tool applies the entire selected file change, so keep implementation files out. Choose a command that runs the same behavior on both versions. Reject build errors, missing dependencies or flaky tests as practice material. If no suitable fix exists, ask for a planted bug instead.

## Choose by name

The library is included in the core npm package. From a prepared Tenacity clone, choose a symptom and start it.

```sh
learn-code practice list
learn-code practice show missing-pause
learn-code practice start missing-pause --repo .
```

The command verifies both versions before creating the exercise. It does not download repositories or install their dependencies.

## Review a suggested edit

Ask the agent to review staged changes or saved files. Run learn-code review --working to capture the exact diff and both commit IDs. In a guided review, predict the riskiest failure, check it with the project tests, then explain why the change works. Passing a prediction is separate from verifying correctness. Include relevant new files explicitly with --include.
