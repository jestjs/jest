# jest-environment-jsdom

## 31.0.0-next.0

### Major Changes

- Upgrade `jsdom` from v26 to v31. The optional canvas backend is now `@napi-rs/canvas` instead of `canvas` ([#16746](https://github.com/jestjs/jest/pull/16746))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`cf9a7e1`](https://github.com/jestjs/jest/commit/cf9a7e1871e195312b0c78505baf678c55d70f01), [`270e6b5`](https://github.com/jestjs/jest/commit/270e6b5ea17aec6ac77cd70251df3d7a349e266e), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0b8e4b8`](https://github.com/jestjs/jest/commit/0b8e4b8222c880150db131f406679be9f1f93fd3), [`d2540f6`](https://github.com/jestjs/jest/commit/d2540f686ef07a78c5311aa5d6df7d20c0699480), [`0788dc5`](https://github.com/jestjs/jest/commit/0788dc5b698ec632504a0a277eb7cf218f6e92ee), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - @jest/environment@31.0.0-next.0
  - @jest/environment-jsdom-abstract@31.0.0-next.0
