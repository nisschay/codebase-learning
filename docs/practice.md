# Practise a real bug

**The report.** A developer switched retries off. A failing function still ran five times. Make it run once and preserve the original error. Normal retries must still work.

Use a trusted clone of [Tenacity](https://github.com/jd/tenacity) with its test dependencies installed. If starting fresh, use a separate folder and Python 3.12 or newer.

```sh
git clone https://github.com/jd/tenacity.git
cd tenacity
python3 -m venv .venv
.venv/bin/python -m pip install pytest tornado trio pytest-asyncio
learn-code drill replay "python -m pytest -q tests/test_tenacity.py::TestEnabled --junitxml=result.xml" \
  --fix 26f719dc73d3c5612b9c1b8d18a7883837790ad8 --test-file tests/test_tenacity.py
```

The command verifies the repair, then gives you the older code with the regression tests. Open the printed practice folder in your editor. Make your change **there**. Keep this terminal in the original clone and use the printed drill ID in place of `d1`.

```sh
learn-code drill check d1
```

Try to explain why a successful call might conceal this bug. When ready, compare your solution with the original.

```sh
learn-code drill reveal d1
```

Keep the copy for as long as you like. Running `learn-code drill clean d1` permanently removes that copy, including your edits.

## Try another project

Ask the skill to find a focused historical fix with a regression test. It needs the commit and its first parent locally. Pass each changed test or fixture with a separate `--test-file`. The tool applies the entire selected file change, so keep implementation files out. Choose a command that runs the same behavior on both versions. Reject build errors, missing dependencies or flaky tests as practice material. If no suitable fix exists, ask for a planted bug instead.
