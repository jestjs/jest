# `babel-plugin-jest-hoist` — agent notes

## What lives here

The whole plugin is one file: `src/index.ts`. It moves calls to the functions in the `FUNCTIONS` table (`jest.mock`, `jest.unmock`, `jest.deepUnmock`, `jest.enableAutomock`, `jest.disableAutomock`) to the top of their block. With CommonJS output that puts them above the `require` calls that the CommonJS transform makes from the `import` statements. With ES module output the imports run first anyway.

- A call moves only when its entry in `FUNCTIONS` accepts its arguments. `jest.unmock(name)` and `jest.mock(name)` with a variable stay in place. A `jest.mock` call whose second argument is not an inline function throws.
- The `ExpressionStatement` visitor finds such a call when the call is its own statement, so `condition && jest.mock('a')` stays in place. It replaces its `jest` object with a `_getJestObj()` call and records that getter call in `hoistedJestGetters`.
- `post` runs after the other plugins. It moves the statement of each recorded getter call, and the variables in `hoistedVariables`, to the top of their block. A call in a class static block stays in place, but a constant that its factory uses moves out of it. A conditional statement that holds hoisted calls, such as `if (condition) jest.mock('a')`, a loop or a `switch`, moves as a whole, with or without braces. The plugin throws when the statement cannot move: when it uses a variable that a statement next to it declares, or a value that a statement above it sets. A statement that holds other code than hoisted calls stays in place: a call in it moves to the top of its own block, and a conditional statement in it is handled on its own. The plugin throws when the block of such a call holds no other code, or when the call has no block, since the call would not move above anything. A `case` is not a block, so a call in a `switch` that holds other code is rejected. The preset of React Native has such a statement. The counters of the coverage plugin do not count as other code, and a temporary variable or a helper function that another plugin adds to the file does not count as a variable of the block. A helper that `@babel/plugin-transform-runtime` loads with `require` does count. Apart from `Object.assign`, a value that a function call or an import sets is not seen. The error names the form that is not hoisted, such as `jest.doMock`. A label moves with its statement. A `switch` that another plugin makes, as regenerator does of an `async` function, is not a conditional statement of the source, and a plain call in it stays in place. A conditional statement of the source in such a `switch` is rejected, since the `switch` holds other code and the call has no block. A call that moves to the top of its own block is rejected when it uses a variable of that block, or a value that the code above it in that block sets, outside its factory. The `for...of` transform for old targets adds a declaration to the loop body, so `for (const name of names) jest.mock(name, factory)` is rejected there. When the factory uses the loop variable, Babel moves the loop body into a function for those targets before the plugin sees the call. The call is then not in a loop: it stays in that function, below the imports, without an error.
- `FUNCTIONS.mock` checks every identifier that a mock factory reads from outside itself. Allowed are the names in `ALLOWED_IDENTIFIERS` when they are globals, names with a `mock` prefix in any case, coverage variables, the named exports of `@jest/globals` such as `jest` and `expect`, a namespace import of it, and constants with a pure value that are declared in the scope of the `jest.mock` call. Those constants are hoisted with the call, and so are the constants they read. The constant that the factory uses moves in every case. A constant that it reads stays in place when something in that chain has no value at the top of the block, such as a class or an import. A read of a `@jest/globals` import becomes `_getJestObj()` for `jest`, and a property of `_getJestGlobals()` for the other names, since the import has no value yet where the hoisted factory can run. A write to such an import in the factory throws, as does the `default` property of the namespace: the getters return the real module, so a write would change it for the whole test file. Anything else throws "Invalid variable access".

## What a change has to handle

- `post` sees the output of the other plugins. An `import`, a `const` or a `let` can be a `var` by then. A `var` that is read above its assignment is `undefined`, where a `const` or a `let` throws and an import already has its value. Check a change with ES module output and with CommonJS output, and with `const` compiled to `var`.
- Calls nest. A mock factory, or a statement that moves, can hold another hoisted call or a variable that another factory uses.

## A pattern the plugin can't handle gets a clear error

This is the rule for a change to the plugin. When the input is not allowed, or the plugin has no correct way to handle it, the plugin throws at compile time with `buildCodeFrameError` and a message that names the problem, like "Invalid variable access" does. A user who needs the pattern can then open an issue.

A change does not add output that works halfway or breaks silently:

- a mock that applies too late, or not at all, without an error
- output that compiles and then throws at run time for a reason the plugin can see
- a guess about what the user meant

A mock applies too late when its call runs below the top of its own block although the plugin moved it. A call in a block is hoisted to the top of that block, not of the file. A call that the plugin leaves where the source has it, such as one in a class static block, keeps the order of the source and is not too late.

A change that stops moving a call that moves today breaks mocks without an error. It needs a reason, and its changeset names the pattern.

## Tests

- `src/__tests__/hoistPlugin.test.ts` runs every case with Babel 7 and with Babel 8 through `babel-plugin-tester`. A case is a snapshot of the output, or `error: /regex/` for input that the plugin rejects.
- `yarn jest e2e/__tests__/babelPluginJestHoist.test.ts` runs the built plugin through `babel-jest`, so run `yarn build:js` first. It covers `e2e/babel-plugin-jest-hoist` with CommonJS output and `e2e/babel-plugin-jest-hoist-esm` with ES modules. A change that the output snapshot can't prove, such as the order in which modules load, belongs there.
