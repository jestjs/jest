# `jest-fake-timers` — agent notes

## Two implementations

- **`ModernFakeTimers`** (default): backed by `@sinonjs/fake-timers` via `withGlobal(global)`. Created scoped to the test environment's global — not the host process global.
- **`LegacyFakeTimers`**: hand-rolled implementation, used only when `fakeTimers: {legacyFakeTimers: true}`. Mocks timer APIs with `jest.fn()`-based replacements. Does not support `setSystemTime`, async advance, or `advanceTimersToNextFrame`.

Both are instantiated in the environment constructor. `jest-runtime` routes `jest.useFakeTimers()` to the right one based on the `legacyFakeTimers` flag.

## Modern timers: non-obvious details

**`withGlobal(global)`** is called with the test environment's VM global, not `globalThis`. This scopes the sinon clock to that context so timer IDs don't bleed across environments.

**`useFakeTimers(config?)`** uninstalls any previous clock before installing a new one. Calling it with no args preserves the current `now` timestamp. Config options: `now` (initial time), `doNotFake` (array of API names to leave real, e.g. `['nextTick']`), `toFake` (array of the only API names to fake; not together with `doNotFake`), `advanceTimers` (auto-advance), `legacyFakeTimers: false`. `nextTick` and `queueMicrotask` stay real unless `toFake` lists them, because packages such as `undici` hang without them.

**`runAllTimers()`** drains recursively — an infinite `setInterval` will hang. Use `runOnlyPendingTimers()` for intervals.

**`dispose()`** calls `useRealTimers()`. It's called by `environment.teardown()` automatically — don't call it manually unless you're implementing a custom environment.

**`now()` / `setSystemTime()`** only return/set fake time when fake timers are installed; otherwise they delegate to real `Date.now()`.

## Benchmark

Run it when you change how fake timers are installed, removed or fired, or when you update `@sinonjs/fake-timers`. It spawns the built CLI, so run `yarn build:js` first:

```bash
node packages/jest-fake-timers/__benchmarks__/test.mts # every case, at two sizes
node packages/jest-fake-timers/__benchmarks__/test.mts all # or few, advance, advance-legacy, step
```

`all` and `few` show the cost per test of `useFakeTimers()` in `beforeEach`. `advance`, `advance-legacy` and `step` show the cost per timer. If that cost is clearly higher at the larger size, it grows faster than the number of tests or pending timers. `advance-legacy` and `step` always show this, because they search all pending timers for each timer that fires. Compare results from the same Node version. `yarn compare-benchmark` does that for two revisions.
