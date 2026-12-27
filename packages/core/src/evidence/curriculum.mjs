import { UsageError } from '../errors.mjs';

export const topics = new Map([
  ['state', {
    title: 'State ownership and lifetime',
    predict: 'Change a value, close the view and reopen it. Which value appears?',
    check: 'Trace one write through storage to the next read. Compare reopening with restarting the process.',
    tradeoff: 'Keeping state near a view simplifies cleanup. Sharing it can keep readers consistent but extends its lifetime.',
    next: 'Open two readers. Close the one that wrote the value. What survives?',
  }],
  ['abstraction', {
    title: 'Abstraction and encapsulation',
    predict: 'Swap two implementations behind the same interface. Which caller assumption could break?',
    check: 'Run the same empty input through both. Compare results, errors and visible side effects.',
    tradeoff: 'Hiding implementation details simplifies callers until a detail like ordering becomes part of the contract.',
    next: 'Find a caller that depends on stable ordering. Design a contract test for it.',
  }],
  ['separation', {
    title: 'Separation of concerns',
    predict: 'If an input arrives through a second entry point, does the same validation run?',
    check: 'Send the same invalid request through both paths. Trace the decision and the error presented to each caller.',
    tradeoff: 'Shared policy prevents drift. Each entry point may still need its own error presentation.',
    next: 'Find a background job that bypasses an interactive check. Where should the rule live?',
  }],
  ['dependencies', {
    title: 'Dependency inversion',
    predict: 'If the storage provider fails, which part of the application decides whether to retry?',
    check: 'Find where a dependency is constructed and where it is consumed. Substitute a failing implementation at that boundary.',
    tradeoff: 'A small interface lets policy survive a provider change. Every extra layer adds another contract to maintain.',
    next: 'Replace a clock with a controlled one. Which time-dependent behavior remains untested?',
  }],
  ['concurrency', {
    title: 'Concurrency and race conditions',
    predict: 'Start two requests. If the newer one finishes first, which result stays visible?',
    check: 'Control completion order with a barrier. Finish the first request last and inspect both writes.',
    tradeoff: 'Cancelling work can save resources. Guarding the final write also handles a completion that raced with cancellation.',
    next: 'Repeat after closing and reopening the consumer. Which callback still owns the result?',
  }],
  ['retries', {
    title: 'Idempotency and retries',
    predict: 'A write succeeds and the reply is lost. How many effects follow a retry?',
    check: 'Replay the same operation identifier, then a distinct one. Count durable effects and compare responses.',
    tradeoff: 'Remembering identifiers prevents duplicate effects within a window but costs storage and requires an expiry policy.',
    next: 'Submit duplicates concurrently before the first response. Which operation makes the decision atomic?',
  }],
  ['errors', {
    title: 'Errors and recovery',
    predict: 'If an operation and its cleanup both fail, which error reaches the caller?',
    check: 'Trigger each failure alone and then together. Inspect cleanup, the reported cause and the retry decision.',
    tradeoff: 'A stable public error helps callers recover. Preserving the underlying cause helps maintainers diagnose failures.',
    next: 'Cancel the operation halfway through. Which resources must still be released?',
  }],
  ['caching', {
    title: 'Caching and consistency',
    predict: 'Write a new value after a cache hit. What does the next reader see?',
    check: 'Record the lookup key, write and invalidation. Compare a warm read with a cold read after the same update.',
    tradeoff: 'Longer expiry reduces reads from storage but can extend the time readers see stale values.',
    next: 'Delay a read until after invalidation. Can an old response refill the cache?',
  }],
  ['performance', {
    title: 'Performance tradeoffs',
    predict: 'Double the input size. Which repeated operation grows fastest?',
    check: 'Count calls at two input sizes under the same cache conditions. Measure latency separately from call count.',
    tradeoff: 'Batching can reduce round trips while increasing peak memory and time to the first result.',
    next: 'Try one unusually large item among small ones. What happens to the slowest request?',
  }],
  ['testing', {
    title: 'Testing and failure isolation',
    predict: 'Which test would fail if a guard stopped rejecting the boundary value?',
    check: 'Run a clean baseline, change only the guard in a scratch copy and identify the first failing assertion. Check for mocks.',
    tradeoff: 'Isolated tests locate faults quickly. A test across a real boundary can catch mismatched assumptions.',
    next: 'Keep the guard and change the caller. Which missing test would now expose a fault?',
  }],
]);

export function curriculumCommand(argv) {
  if (argv.includes('--help')) return console.log('usage: learn-code curriculum [principle]');
  if (!argv.length) return console.log([...topics].map(([id, topic]) => id + ' - ' + topic.title).join('\n'));
  const topic = topics.get(argv[0]);
  if (!topic || argv.length !== 1) throw new UsageError('Choose one principle from learn-code curriculum.');
  console.log(['# ' + topic.title, 'Choose a real path in the current repository. Verify each claim against its source and tests.',
    'Predict - ' + topic.predict, 'Check - ' + topic.check, 'Tradeoff - ' + topic.tradeoff, 'Try next - ' + topic.next].join('\n\n'));
}
