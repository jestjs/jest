# `babel-plugin-jest-hoist` — agent notes

## What lives here

The whole plugin is one file: `src/index.ts`. It moves the calls in the `FUNCTIONS` table (`jest.mock`, `jest.unmock`, `jest.deepUnmock`, `jest.enableAutomock`, `jest.disableAutomock`) to the top of their block, above the `require` calls that the CommonJS transform makes from the `import` statements.

- The `ExpressionStatement` visitor finds a hoistable call, replaces its `jest` object with the `_getJestObj()` getter and records the call in `hoistedJestGetters`.
- `post` runs after the other plugins, so after the CommonJS transform. It moves the recorded statements and the variables in `hoistedVariables` to the top of their block.
- `FUNCTIONS.mock` checks every identifier that a mock factory reads from outside itself. Allowed are the names in `ALLOWED_IDENTIFIERS` when they are globals, names with a `mock` prefix, coverage variables, constants with a pure value (these are hoisted with the call) and `jest` from `@jest/globals`. Anything else throws "Invalid variable access".

## A pattern the plugin can't handle gets a clear error

When the input is not allowed, or the plugin has no correct way to handle it, the plugin throws at compile time with `buildCodeFrameError` and a message that names the problem, like "Invalid variable access" does. A user who needs the pattern can then open an issue.

The output never works halfway and never breaks silently. That rules out:

- a mock that applies too late, or not at all, without an error
- output that compiles and then throws at run time for a reason the plugin can see
- a guess about what the user meant

## Tests

- `src/__tests__/hoistPlugin.test.ts` runs every case with Babel 7 and with Babel 8 through `babel-plugin-tester`. A case is a snapshot of the output, or `error: /regex/` for input that the plugin rejects.
- `e2e/babel-plugin-jest-hoist` runs the built plugin through `babel-jest`: `yarn build:js` first, then `yarn jest e2e/__tests__/babelPluginJestHoist.test.ts`. A change that the output snapshot can't prove, such as the order in which modules load, belongs there.
