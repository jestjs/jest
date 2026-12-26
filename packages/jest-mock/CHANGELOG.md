# jest-mock

## 31.0.0-next.0

### Major Changes

- Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports ([#16604](https://github.com/jestjs/jest/pull/16604))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Add construct signature to `MockedClass` ([#16189](https://github.com/jestjs/jest/pull/16189))
- Fix `spyOn` typings for overloaded methods so `mockReturnValue`, `mockResolvedValue`, and `mockRejectedValue` (and their `*Once` variants) accept any overload's return or resolved value instead of collapsing to the last overload ([#16191](https://github.com/jestjs/jest/pull/16191))
- Restore `withImplementation(...)` after sync throws and async rejections ([#16219](https://github.com/jestjs/jest/pull/16219))
- Skip accessor properties when clearing mocks on the global at teardown, so a test file that never reads a lazy global whose getter calls `require()` no longer fails ([#16586](https://github.com/jestjs/jest/pull/16586))
- Prevent failed `jest.spyOn()` and `jest.replaceProperty()` calls from throwing again or overwriting later changes during `jest.restoreAllMocks()` ([#16779](https://github.com/jestjs/jest/pull/16779))
- Release a spy when `mockRestore` is called, so that `restoreAllMocks` does not overwrite a value assigned after it ([#16757](https://github.com/jestjs/jest/pull/16757))
- Restore getter and setter spies independently when both accessors of the same property are spied on ([#16735](https://github.com/jestjs/jest/pull/16735))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`14fe238`](https://github.com/jestjs/jest/commit/14fe238d578d2b5fbeccce02d67ab9bd9e544750), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`a64d523`](https://github.com/jestjs/jest/commit/a64d523aa48f98ff1bcb3e2051608d3d93f0f706), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6724d53`](https://github.com/jestjs/jest/commit/6724d535931d3914a88dd132c3c5850eb81eec1e), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`109088d`](https://github.com/jestjs/jest/commit/109088df838b1cf747eb1a9d5f6a0ed7a543c4b0), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`5df842d`](https://github.com/jestjs/jest/commit/5df842d1f1809d0ad7fdd00b47c659c4b328dff3), [`cb93c25`](https://github.com/jestjs/jest/commit/cb93c2584d58ac2f63ee9fb9bb0522d69ef2362b), [`8cfc93b`](https://github.com/jestjs/jest/commit/8cfc93bcf7339c02e59f10f36607f1a12284f4e6), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0ef3f19`](https://github.com/jestjs/jest/commit/0ef3f19124bdfa874254e49faa7d4805bb60737c)]:
  - @jest/expect-utils@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - @jest/types@31.0.0-next.0
