# jest-changed-files

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Minor Changes

- Resolve the VCS roots once per set of roots and reuse them across `--onlyChanged` runs, instead of shelling out to `git`, `hg` and `sl` on every run ([#16434](https://github.com/jestjs/jest/pull/16434))

### Patch Changes

- Replace the `execa` dependency with `tinyexec`, which has no dependencies ([#16853](https://github.com/jestjs/jest/pull/16853))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`2727462`](https://github.com/jestjs/jest/commit/2727462cbda3659e8aacd26308ebc452a232f54c), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`d485ea8`](https://github.com/jestjs/jest/commit/d485ea87830722fcdf0cc059cab4bde1201a20ca), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`bc4b97e`](https://github.com/jestjs/jest/commit/bc4b97ed5ded26dcb78a09407780fef30502604e), [`6ec16f7`](https://github.com/jestjs/jest/commit/6ec16f7e16e5f71f6152e8aed45a038c78de43b3), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`54d5f2d`](https://github.com/jestjs/jest/commit/54d5f2d4f14dd7a149b074c219e322c3204140d0), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`08e3f5e`](https://github.com/jestjs/jest/commit/08e3f5e7925e32fff121921ea715a51dd26083fd), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`d485ea8`](https://github.com/jestjs/jest/commit/d485ea87830722fcdf0cc059cab4bde1201a20ca), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - jest-util@31.0.0-next.0
