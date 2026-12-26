# jest-resolve-dependencies

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Do not resolve the dependencies of every file in a project that contains none of the changed files ([#16801](https://github.com/jestjs/jest/pull/16801))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`32c3127`](https://github.com/jestjs/jest/commit/32c3127d183be4d6e810504ee7142a475dfbda2d), [`4a388c1`](https://github.com/jestjs/jest/commit/4a388c187187c0bf70855934fbc1fe4cc955a4f0), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`78c732e`](https://github.com/jestjs/jest/commit/78c732ef69d31a3ba6c93c962914781395a638a0), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`f2698eb`](https://github.com/jestjs/jest/commit/f2698eb1fff685b5ac548b627e2002fd1090a8ff)]:
  - jest-snapshot@31.0.0-next.0
  - jest-regex-util@31.0.0-next.0
