# @jest/source-map

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `SourceMapSupport#getCallsite` reports a 1-indexed column for a mapped position, so `--testLocationInResults` columns are 1-indexed with `jest-jasmine2` too ([#16632](https://github.com/jestjs/jest/pull/16632))
- `SourceMapSupport#getCallsite` returns a plain object, like `util.getCallSites()`, instead of a V8 `CallSite` ([#16632](https://github.com/jestjs/jest/pull/16632))
- Remove the deprecated `getCallsite` export; use `SourceMapSupport#getCallsite` ([#16632](https://github.com/jestjs/jest/pull/16632))

### Patch Changes

- Format a stack trace without copying every frame. For a file that Jest did not transform, read the file and its source map once per worker instead of once per test file ([#16706](https://github.com/jestjs/jest/pull/16706))
- Keep `[as method]` in stack frames when the function and method names have equal length ([#16654](https://github.com/jestjs/jest/pull/16654))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
