# jest-environment-node

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Clean up objects that a test file creates and puts on `globalThis`. `globalsCleanup` skipped plain objects, arrays, class instances and functions, so `'on'` did not release their memory and `'soft'` did not warn about them ([#16691](https://github.com/jestjs/jest/pull/16691))
- Load the globals that Node implements with undici, such as `Request` and `Headers`, only when a test uses them ([#16768](https://github.com/jestjs/jest/pull/16768))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`db6a696`](https://github.com/jestjs/jest/commit/db6a6961f1a04bc53a7eeadf02ebb98fa8fc18d4), [`14fe238`](https://github.com/jestjs/jest/commit/14fe238d578d2b5fbeccce02d67ab9bd9e544750), [`1da3bd6`](https://github.com/jestjs/jest/commit/1da3bd6868b2bff9776e6427e1c32b2646e72438), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`d6ccf55`](https://github.com/jestjs/jest/commit/d6ccf5599a78c1cd61e768b8312a3f6b6e0f2e87), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`8270228`](https://github.com/jestjs/jest/commit/827022885940ca31ce8260a5b0a1f807e1844364), [`e64eb71`](https://github.com/jestjs/jest/commit/e64eb71e28356b7c5842588211da9ec05d5a1273), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`b79dd04`](https://github.com/jestjs/jest/commit/b79dd04c554d7257707e76ad23f930cbe104f8af), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0ef3f19`](https://github.com/jestjs/jest/commit/0ef3f19124bdfa874254e49faa7d4805bb60737c)]:
  - jest-mock@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - @jest/environment@31.0.0-next.0
  - @jest/fake-timers@31.0.0-next.0
  - @jest/types@31.0.0-next.0
  - jest-validate@31.0.0-next.0
