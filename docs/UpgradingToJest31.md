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

## Test Runner Behavior Changes

### Dots after a `$variable` in `.each` titles

A `.` that follows a `$variable` and is not part of its key path stays in the title. `v$major.$minor` gives `v1.2`, where Jest 30 gave `v12`.

Snapshots of these tests are stored under the new title. Run Jest with `-u` to update them.

### `--testLocationInResults` columns

`column` is 1-indexed with every test runner. With `jest-jasmine2` it was 0-indexed in Jest 30.

### `testTimeout` in a project config

Jest applies [`testTimeout`](/docs/configuration#testtimeout-number) from a project config. Jest 30 accepted the option there but used the root value, or 5000 ms.

If tests now time out, raise the project's `testTimeout` or remove it.

### `coverageMap` in custom reporters

With `--coverage`, Jest builds the coverage map before it calls any reporter's `onRunComplete`. A custom reporter can read `results.coverageMap` there, whatever its position in `reporters`. Since Jest 28 the map was `undefined` for reporters listed before the built-in coverage reporter, which was every custom reporter.

Coverage for untested files is collected in that step, so `onRunComplete` of every reporter now starts after it.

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

### `arrayContaining`, `arrayOf` and `objectContaining` compare iterables

`expect.arrayContaining`, `expect.arrayOf`, `expect.objectContaining` and their `expect.not` versions compare the contents of `Set`, `Map` and other iterable objects, as `toEqual` does. In Jest 30 two such objects of the same type matched whatever they contained.

If a test now fails, check that it expects the right contents. The comparison consumes generators and other iterators, so a test that expects the same iterator object it received now fails. Use `expect.any(Object)` for that property, or check it with `toBe`.

### Binary data is compared by its bytes

`toEqual`, `toMatchObject` and snapshot property matchers compare an `ArrayBuffer`, a `SharedArrayBuffer` and a `DataView` by the bytes it holds. In Jest 30 any two of them were equal, because their bytes are in an internal slot and there was nothing else to compare:

```js
// Passed in Jest 30, fails in Jest 31
expect(Uint8Array.from([1, 2]).buffer).toEqual(Uint8Array.from([3, 4]).buffer);
```

For the same reason `toMatchObject` now compares a typed array by its elements instead of treating a shorter one as a subset of a longer one, as it already did for arrays:

```js
// Passed in Jest 30, fails in Jest 31
expect({body: Uint8Array.from([1, 2, 3])}).toMatchObject({
  body: Uint8Array.from([1, 2]),
});
```

A buffer whose bytes have been transferred away is equal to another detached buffer and to nothing else, since there are no bytes left to compare. Properties added to a buffer or a view are still compared, as on any other object.

### `.resolves` and `.rejects` failures have a `cause`

When a promise settles the wrong way with an error, the assertion error that `.resolves` or `.rejects` throws now has that error as its `cause`. The failure report prints the original stack trace.

This affects tests that check these assertion errors, such as tests of custom matchers. `toThrow(new Error(message))` no longer matches, because it also compares `cause`. Pass the message as a string instead. Snapshots from `toThrowErrorMatchingSnapshot` and `toThrowErrorMatchingInlineSnapshot` gain a `Cause:` line.

### `Blob` and `File` objects are compared by their metadata

Matchers such as `toEqual` and `toHaveBeenCalledWith` compare `Blob` objects by `size` and `type`, and `File` objects also by `name`. In Jest 30 any two were equal in the jsdom environment, unless properties added to them differed.

If a test now fails, check that it expects the right file. The content is not compared.

### `ArrayBuffer` and `DataView` snapshots contain the bytes

`pretty-format` prints the bytes of every `ArrayBuffer` and `DataView`. Jest 30 printed some of them as `ArrayBuffer []` or `DataView []`, such as `Float32Array.of(1).buffer` in the node environment and the result of `crypto.subtle.digest()` from `node:crypto` in the jsdom environment.

If a snapshot now fails for this reason, check the bytes and run Jest with `-u` to update it.

## Module & Runtime Changes

### JSON imports need an import attribute

Under native ESM, importing JSON without an import attribute throws `ERR_IMPORT_ATTRIBUTE_MISSING`, as it does in Node. Jest 30 printed a warning.

```js
import config from './config.json' with {type: 'json'};

const {default: data} = await import('./data.json', {with: {type: 'json'}});
```

### Custom resolvers are not called for Jest's own modules

Jest no longer calls a custom [`resolver`](/docs/configuration#resolver-string) for the modules that its own packages load inside the test environment, such as the dependencies of `jest-circus` and `expect`. It finds them with the default resolver.

The resolver still handles everything your tests and source files load, including `expect` when a test file requires it. If your resolver replaced one of Jest's own dependencies, that replacement no longer applies.

## Package API Changes

- `SourceMapSupport#getCallsite` returns a plain object with `functionName`, `scriptName`, `lineNumber` and `columnNumber`, like [`util.getCallSites()`](https://nodejs.org/api/util.html#utilgetcallsitesframecount-options). Replace `getFileName()`, `getLineNumber()` and `getColumnNumber()` with `scriptName`, `lineNumber` and `columnNumber`.
- `@jest/source-map` no longer exports `getCallsite`. Use `SourceMapSupport#getCallsite`. A mapped position reports a 1-indexed column.
- Type definitions no longer expose internal types that have been importable since Jest 30.4, such as `MockFunctionState` from `jest-mock` and `FormattedTestResult` from `@jest/test-result`.
