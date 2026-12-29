# `jest-environment-node` / `jest-environment-jsdom` — agent notes

Both implement the `JestEnvironment` interface from `@jest/environment`. Read this when writing a custom environment.

## The `JestEnvironment` interface

Key members every environment must provide:

- `global` — the VM context object. `jest-runtime` installs module globals here.
- `fakeTimers` / `fakeTimersModern` — created by the environment; both must be non-null (one will be used depending on `legacyFakeTimers` config).
- `getVmContext()` — returns the `node:vm` `Context`. Must return `null` after `teardown()`.
- `exportConditions()` — package.json export conditions for module resolution. Default: `customExportConditions` field.
- `handleTestEvent?(event, state)` — optional; receives every jest-circus event. Async handlers are awaited.
- `setup()` / `teardown()` — lifecycle hooks. `teardown()` is called even if `setup()` threw. Call `super.teardown()` when extending.

## `jest-environment-node` specifics

**Export conditions**: `['node', 'node-addons']` by default. Override via `testEnvironmentOptions.customExportConditions`.

**Global object**: The context is created with `vm.constants.DONT_CONTEXTIFY`, so `global` is an ordinary global object. Don't pass an object to `createContext()`: Node then intercepts every access to a global, which makes reading one about 100 times slower.

**`GlobalsCleaner`**: Remembers the values that are on `global` at the end of the constructor. At teardown, it cleans up the values that aren't among them. This is how the built-ins and Jest's own globals survive while user-created globals are cleaned up. A value that a test overwrote or deleted before teardown isn't cleaned up.

**`globalsCleanup`**: `testEnvironmentOptions.globalsCleanup: 'on' | 'soft' | 'off'`. `'on'` deletes the properties of tracked globals at teardown, `'soft'` (default) instead wraps them in accessors that emit a `JEST-01` deprecation warning, `'off'` disables cleanup. Each environment uses its own mode, so test files with different modes can run in the same worker. `Symbol.for('$$jest-deletion-mode')` on the worker's `globalThis` only holds the mode of the last environment that was created.

**Storage globals** (`localStorage`/`sessionStorage`): Installed as passthrough getters on Node 25+ to avoid warnings and keep `GlobalsCleaner` away from them.

## `jest-environment-jsdom` specifics

The concrete class is a thin wrapper over `jest-environment-jsdom-abstract`, which accepts the `jsdom` module as a constructor argument.

**Export conditions**: `['browser']` by default — resolves browser-oriented package.json `exports` entries.

**JSDOM versions**: The abstract class handles both JSDOM 26 (`virtualConsole.sendTo`) and JSDOM 27+ (`virtualConsole.forwardTo`).

## Per-file environment override

```js
/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://example.com", "customExportConditions": ["browser"]}
 */
```

`jest-runner` extracts these via `jest-docblock` and merges `@jest-environment-options` into `testEnvironmentOptions` for that file only.

## Hard rules

- `getVmContext()` must return `null` after teardown — prevents module execution in a torn-down environment.
- Never share mutable state between environment instances — each test file gets its own instance.
- `teardown()` must be idempotent.
