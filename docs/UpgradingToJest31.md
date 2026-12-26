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

## Configuration Changes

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

### `ci` in the config file

Jest now reads `ci` from the config file. Before, only the `--ci` flag worked, and a `ci` value in the config even turned off the CI detection. With `ci: true`, a test with a new snapshot now fails, and Jest does not write the snapshot. Run Jest with `--ci=false` or `--updateSnapshot` to write it.

### Options set to `undefined`

An option that is set to `undefined` now keeps the value of the preset, or the default value. Before, it removed that value. To remove the `testMatch` of a preset, for example to use `testRegex`, set `testMatch: null`.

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

### Dots after a `$variable` in `.each` titles

A `.` that follows a `$variable` and is not part of its key path stays in the title. `v$major.$minor` gives `v1.2`, where Jest 30 gave `v12`.

Snapshots of these tests are stored under the new title. Run Jest with `-u` to update them.

### `%` inside values in `.each` titles

A `%` inside a printed value no longer counts as a placeholder. `test.each([[{format: '%d/%m'}, '25/12']])('%p as %s', …)` gives `{"format": "%d/%m"} as 25/12`, where Jest 30 gave `{"format": "NaN/%m"} as %s`.

Two other titles change. `%c` stays in the title and does not use up a value, and a second `%#` no longer adds values to the end.

Snapshots of these tests are stored under the new title. Run Jest with `-u` to update them.

### `--testLocationInResults` columns

`column` is 1-indexed with every test runner. With `jest-jasmine2` it was 0-indexed in Jest 30.

### `expect.assertions` in concurrent tests

With `jest-circus`, every `test.concurrent` test has its own assertion count for `expect.assertions()` and `expect.hasAssertions()`. In Jest 30, tests that ran at the same time shared one count, so a concurrent test that calls `expect.hasAssertions()` but makes no assertion could pass. It now fails.

An assertion counts for a concurrent test only if it runs in the async context of that test. A callback of something created in `beforeAll`, such as the request handler of an HTTP server, can run outside that context. An assertion there counts for the next test that starts, so both tests can fail their `expect.assertions()` check. To fix this, collect the value in the callback and assert on it in the test.

### `testTimeout` in a project config

Jest applies [`testTimeout`](/docs/configuration#testtimeout-number) from a project config. Jest 30 accepted the option there but used the root value, or 5000 ms.

If tests now time out, raise the project's `testTimeout` or remove it.

### `coverageMap` in custom reporters

With `--coverage`, Jest builds the coverage map before it calls any reporter's `onRunComplete`. A custom reporter can read `results.coverageMap` there, whatever its position in `reporters`. Since Jest 28 the map was `undefined` for reporters listed before the built-in coverage reporter, which was every custom reporter.

Coverage for untested files is collected in that step, so `onRunComplete` of every reporter now starts after it.

### More files in `babel` coverage

With `coverageProvider: 'babel'`, coverage includes every file your config selects. Jest 30 left out these files:

- `babel-jest`: files outside the working directory. A monorepo package that a test loads from a sibling folder is one example.
- `@jest/transform`: files outside `rootDir`. It instruments files that have no transformer, or a transformer without `canInstrument`.
- Both packages: files below a `node_modules` folder, when `coveragePathIgnorePatterns` allows them.

Coverage percentages can change, so a [`coverageThreshold`](/docs/configuration#coveragethreshold-object) that passed before can fail. To leave files out, add their paths to [`coveragePathIgnorePatterns`](/docs/configuration#coveragepathignorepatterns-arraystring). Keep `/node_modules/` in that list unless you want coverage for dependencies.

## Matcher Changes

### `toMatchObject` compares regular expressions

`toMatchObject` and snapshot property matchers compare an expected regular expression by its source and flags. In Jest 30 it matched every value.

It does not test a string against the expression. Use `expect.stringMatching` for that:

```js
expect({message: 'hello'}).toMatchObject({
  message: expect.stringMatching(/hello/),
});
```

### `toMatchObject` compares `URL`, `Blob` and `File` objects

`toMatchObject` and snapshot property matchers compare an expected `URL` by `href`, a `Blob` by `size` and `type`, and a `File` also by `name`. In Jest 30 any two `URL` objects matched, and in the jsdom environment any two `Blob` or `File` objects.

If a test now fails, check that it expects the right URL or file. The content of a `Blob` or `File` is not compared.

### `toHaveProperty` compares properties of primitives

`toHaveProperty(keyPath, value)` compares the value when the last property belongs to a primitive. In Jest 30 `expect({name: 'Ada'}).toHaveProperty('name.length', 6)` passed, because the matcher only checked that `length` exists. The same applies to a `Proxy` that returns a value for a property that the `in` operator does not find.

If a test now fails, check that it expects the right value.

### `arrayContaining`, `arrayOf` and `objectContaining` compare iterables

`expect.arrayContaining`, `expect.arrayOf`, `expect.objectContaining` and their `expect.not` versions compare the contents of `Set`, `Map` and other iterable objects, as `toEqual` does. In Jest 30 two such objects of the same type matched whatever they contained.

If a test now fails, check that it expects the right contents. The comparison consumes generators and other iterators, so a test that expects the same iterator object it received now fails. Use `expect.any(Object)` for that property, or check it with `toBe`.

### `.resolves` and `.rejects` failures have a `cause`

When a promise settles the wrong way with an error, the assertion error that `.resolves` or `.rejects` throws now has that error as its `cause`. The failure report prints the original stack trace.

This affects tests that check these assertion errors, such as tests of custom matchers. `toThrow(new Error(message))` no longer matches, because it also compares `cause`. Pass the message as a string instead. Snapshots from `toThrowErrorMatchingSnapshot` and `toThrowErrorMatchingInlineSnapshot` gain a `Cause:` line.

### `Blob` and `File` objects are compared by their metadata

Matchers such as `toEqual` and `toHaveBeenCalledWith` compare `Blob` objects by `size` and `type`, and `File` objects also by `name`. In Jest 30 any two were equal in the jsdom environment, unless properties added to them differed.

If a test now fails, check that it expects the right file. The content is not compared.

### `ArrayBuffer` and `DataView` snapshots contain the bytes

`pretty-format` prints the bytes of every `ArrayBuffer` and `DataView`. Jest 30 printed some of them as `ArrayBuffer []` or `DataView []`, such as `Float32Array.of(1).buffer` in the node environment and the result of `crypto.subtle.digest()` from `node:crypto` in the jsdom environment.

If a snapshot now fails for this reason, check the bytes and run Jest with `-u` to update it.

## Snapshots and Output Changes

### Boxed primitives in `pretty-format`

`Number`, `String`, `Boolean`, `BigInt` and `Symbol` objects are printed with the primitive they wrap. `new Number(1)` gives `[Number: 1]`, where Jest 30 gave `Number {}`. Properties added to such an object and the name of a subclass are no longer printed.

Run Jest with `-u` to update snapshots that contain these objects.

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

### Custom resolvers are not called for Jest's own modules

Jest no longer calls a custom [`resolver`](/docs/configuration#resolver-string) for the modules that its own packages load inside the test environment, such as the dependencies of `jest-circus` and `expect`. It finds them with the default resolver.

The resolver still handles everything your tests and source files load, including `expect` when a test file requires it. If your resolver replaced one of Jest's own dependencies, that replacement no longer applies.

### Files are found with the Node `fs` APIs

Without Watchman, Jest finds files with the Node `fs` APIs, also when the config sets [`haste`](/docs/configuration#haste-object). In Jest 30, a config with `haste` but without `forceNodeFilesystemAPI` used the system `find` on Linux and macOS.

File extensions are then matched case-sensitively. Jest no longer finds files such as `Example.JS` for mocks, for coverage of untested files, or as tests when your `testMatch` or `testRegex` matches them. Rename the files, or add `JS` to [`moduleFileExtensions`](/docs/configuration#modulefileextensions-arraystring).

### CommonJS dependencies run first in an ESM graph with top-level `await`

On Node 24.9 and later, Jest links a native ESM graph with top-level `await` completely before it runs the ES modules. The CommonJS dependencies run before all the ES modules, as they already do in a graph without top-level `await`. A test file that uses `await import()` at the top level is such a graph.

In Jest 30, an ES module could run before a CommonJS module that a later `import` loads. If the CommonJS module needs that setup, move the setup to [`setupFiles`](/docs/configuration#setupfiles-array), or import the CommonJS module dynamically:

```js
import './set-env.mjs';

const {default: config} = await import('./config.cjs');
```

### A CommonJS module that throws on `import` runs once

When native ESM imports a CommonJS module that throws, Jest keeps the error and later imports of the module throw it again, as in Node. Jest 30 ran the module again on every import.

If a test changes the environment or registers a mock and then imports the module again, call `jest.resetModules()` first:

```js
process.env.PORT = 'invalid';
await expect(import('./config.cjs')).rejects.toThrow('Invalid port');

jest.resetModules();
process.env.PORT = '8080';
await import('./config.cjs');
```

### Failed ESM imports have the error codes of Node

An `import` that fails for one of these reasons has the error code that Node gives it. In Jest 30 the code was `MODULE_NOT_FOUND`, which is still the code of a failed `require()`.

| Import                                    | Code                             |
| ----------------------------------------- | -------------------------------- |
| Missing file or package                   | `ERR_MODULE_NOT_FOUND`           |
| Unknown `node:` specifier                 | `ERR_UNKNOWN_BUILTIN_MODULE`     |
| URL scheme other than `file:` and `data:` | `ERR_UNSUPPORTED_ESM_URL_SCHEME` |

Update code that checks `error.code` after a failed `import()`.

### Relative and absolute ESM imports are percent-decoded

Under native ESM, Jest decodes percent-encoding in a relative or absolute specifier, as Node does. `import './a%20b.mjs'` loads the file `a b.mjs`. The same applies to `jest.unstable_mockModule`.

- To import a file with a literal `%` in its name, write `%25`: `./100%25.mjs` loads `100%.mjs`.
- To import an absolute path that can contain `%`, such as one built from `import.meta.dirname`, convert it with `pathToFileURL(file).href`.
- A `moduleNameMapper` pattern now matches the decoded specifier.

## Package API Changes

- `SourceMapSupport#getCallsite` returns a plain object with `functionName`, `scriptName`, `lineNumber` and `columnNumber`, like [`util.getCallSites()`](https://nodejs.org/api/util.html#utilgetcallsitesframecount-options). Replace `getFileName()`, `getLineNumber()` and `getColumnNumber()` with `scriptName`, `lineNumber` and `columnNumber`.
- `@jest/source-map` no longer exports `getCallsite`. Use `SourceMapSupport#getCallsite`. A mapped position reports a 1-indexed column.
- Type definitions no longer expose internal types that have been importable since Jest 30.4, such as `MockFunctionState` from `jest-mock` and `FormattedTestResult` from `@jest/test-result`.
- `Circus.DescribeBlock` no longer has `tests`. Read `children` and keep the entries whose `type` is `'test'`.
- `GlobalConfig.workerThreads` is required.
- `SnapshotState#clear` requires the test identity.
