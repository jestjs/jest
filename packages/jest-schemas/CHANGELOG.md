# @jest/schemas

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Remove the `sandboxInjectedGlobals` option. `jest-environment-node` and `jest-environment-jsdom` run tests with an ordinary global object, where reading a global is as fast as reading an injected one ([#17026](https://github.com/jestjs/jest/pull/17026))

### Patch Changes

- Allow `testMatch: null` in the config type and schema, which removes the `testMatch` of a preset ([#17099](https://github.com/jestjs/jest/pull/17099))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
