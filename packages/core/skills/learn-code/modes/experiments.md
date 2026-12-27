# Check a prediction

Read the project's own tests and CI commands. Use a narrow test and the right revision. Only run trusted code. Prefer a fake dependency and a local test. Do not print private data.

    learn-code trace "python -m pytest -q -s tests/test_example.py" --probe 'app.py:42=print("@@LC@@", count)'
    learn-code trace "swift test --filter OtpTests" --edit 'Sources/Otp/Api.swift:40=throw URLError(.notConnectedToInternet)' --baseline
    learn-code trace "bundle exec rspec spec/order_spec.rb" --edit 'app/models/order.rb:30-33=' --baseline

Write the probe in the project's language and start its output with `@@LC@@`. Use the line numbers in the selected version. Trace uses the checkout's installed dependencies. Try it before deciding a runner is missing. Allow longer than its timeout in your shell. No print can mean the test missed the line or the runner hid output. Enable passing test output or use a failing assertion in the scratch copy to expose the value. If the unmodified test fails, investigate that before drawing conclusions. For a deletion or a same-size edit, first confirm a probe prints at the edited path. Workspace links, editable installs and caches can load the original file. If you cannot observe the probe, report the result as inconclusive. A passing test after deletion only tells you the selected run did not detect the change.

Without the CLI, use a disposable detached Git worktree at the chosen commit, with cleanup even after failure. Keep experiments out of the real checkout. Skip execution if you cannot safely reproduce the setup.
