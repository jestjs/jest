---
id: upgrading-to-jest31
title: From v30 to v31
---

Upgrading Jest from v30 to v31? This guide aims to help refactoring your configuration and tests.

:::info

See [changelog](https://github.com/jestjs/jest/blob/main/CHANGELOG.md#3100) for the full list of changes.

:::

:::note

Upgrading from an older version? You can see the upgrade guide from v29 to v30 [here](/docs/upgrading-to-jest30).

:::

## Compatibility

- The minimum TypeScript version is now 5.7. Update TypeScript if you use type definitions of Jest or any of its packages.
- Jest 31 drops support for Node 18, 20 and 25. The supported versions are `^22.22.2 || ^24.15.0 || >=26.0.0`. Ensure your environment is using a compatible Node release before upgrading.
- A custom [`resolver`](/docs/configuration#resolver-string) has to support package [`exports`](https://nodejs.org/api/packages.html#exports), because Jest resolves some of its own dependencies through it. If yours does not, fall back to `options.defaultResolver`.

## Configuration Updates

### `babel-jest` is no longer the default transformer

`transform` defaults to `{}`. Jest runs your files as they are, and erases the type annotations of `.ts`, `.mts` and `.cts` files the way Node does. Installing Jest no longer installs `babel-jest`.

If your project relies on Babel, install it and configure it:

```bash npm2yarn
npm install --save-dev babel-jest @babel/core
```

```js title="jest.config.js"
module.exports = {
  transform: {
    '\\.[jt]sx?$': 'babel-jest',
  },
};
```

You need Babel when:

- Your tests rely on `jest.mock()` calls being hoisted above the `import` or `require` of the module they mock. Only `babel-plugin-jest-hoist`, which `babel-jest` applies, does that. Without it, a `jest.mock()` call below the import leaves the real module in place.
- Your files use `import`/`export` and are loaded as CommonJS, and your Babel configuration compiles them.
- Your files use JSX, Flow, or TypeScript features that emit code: `enum`, `namespace`, parameter properties, decorators.

Without a transformer there is no source map, so a stack frame shows the name V8 gives it. Where `babel-jest` printed `at Object.toBe (sum.test.js:4:21)`, the frame now reads `at Object.<anonymous> (sum.test.js:4:21)`. Line and column are unchanged.

A config that already sets `transform` is unaffected, except that a `'babel-jest'` entry now resolves from your project, so `babel-jest` must be installed there.

### `coverageProvider` defaults to `v8`

Coverage is collected with V8's built-in coverage unless you say otherwise. V8 and Istanbul count branches and functions differently, so expect your numbers to move, and review your `coverageThreshold` values. `/* istanbul ignore next */` comments do nothing with this provider; use `/* c8 ignore next */`.

To keep the Jest 30 behavior:

```js title="jest.config.js"
module.exports = {
  coverageProvider: 'babel',
};
```

## Test Runner Behavior Changes

### Globals are deleted between test files

`testEnvironmentOptions.globalsCleanup` now defaults to `'on'`. When a test file finishes, Jest deletes the properties of the objects that the file put on the global scope. Code that reads such a property after its test file finished gets `undefined`.

Jest 30 defaulted to `'soft'`, which kept the properties and emitted a `JEST-01` deprecation warning on access. If your suite printed that warning, release the reference it names, or turn the cleanup off:

```js
const {defineConfig} = require('jest');

module.exports = defineConfig({
  testEnvironment: 'node',
  testEnvironmentOptions: {
    globalsCleanup: 'off',
  },
});
```

### `--testLocationInResults` columns

`column` is 1-indexed with every test runner. With `jest-jasmine2` it was 0-indexed in Jest 30.

### `coverageMap` in custom reporters

With `--coverage`, Jest builds the coverage map before it calls any reporter's `onRunComplete`. A custom reporter can read `aggregatedResult.coverageMap` there, whatever its position in `reporters`. Since Jest 28 the map was `undefined` for reporters listed before the built-in coverage reporter, which was every custom reporter.

Coverage for untested files is collected in that step, so `onRunComplete` of every reporter now starts after it.

## Snapshots

### Snapshot hints must be strings

`toMatchSnapshot` and `toThrowErrorMatchingSnapshot` throw when the hint is not a string.

```js
expect(value).toMatchSnapshot({id: expect.any(Number)}, 'created user');
```

## Module & Runtime Changes

### `.mts` is always ESM, `.cts` is always CommonJS

Jest decides the module format of `.mts` and `.cts` files on the extension alone, as Node does. In Jest 30 both were CommonJS unless listed in `extensionsToTreatAsEsm`.

- A `.mts` file loads as an ECMAScript Module, so a transformer has to emit ESM for it. `.mts` in `extensionsToTreatAsEsm` is still accepted.
- A `.cts` file loads as CommonJS. `.cts` in `extensionsToTreatAsEsm` is a configuration error.

### JSON imports need an import attribute

Under native ESM, importing JSON without an import attribute throws `ERR_IMPORT_ATTRIBUTE_MISSING`, as it does in Node. Jest 30 printed a warning.

```js
import config from './config.json' with {type: 'json'};

const {default: data} = await import('./data.json', {with: {type: 'json'}});
```

## Package API Changes

- `SourceMapSupport#getCallsite` returns a plain object with `functionName`, `scriptName`, `lineNumber` and `columnNumber`, like [`util.getCallSites()`](https://nodejs.org/api/util.html#utilgetcallsitesframecount-options). Replace `getFileName()`, `getLineNumber()` and `getColumnNumber()` with `scriptName`, `lineNumber` and `columnNumber`.
- `@jest/source-map` no longer exports `getCallsite`. Use `SourceMapSupport#getCallsite`. A mapped position reports a 1-indexed column.
- `Circus.DescribeBlock` no longer has `tests`. Read `children` and keep the entries whose `type` is `'test'`.
- `GlobalConfig.workerThreads` is required.
- `SnapshotState#clear` requires the test identity.
