# @jest/reporters

## 31.0.0-next.0

### Major Changes

- Make the completed `coverageMap` available before calling reporters' `onRunComplete`, without changing reporter output order ([#16431](https://github.com/jestjs/jest/pull/16431))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Collect untested files from a project's own `collectCoverageFrom` when the global config does not set one, so `--coverage` reports untested files across tested projects in a multi-project run ([#16359](https://github.com/jestjs/jest/pull/16359))
- Don't tell an `npx jest` run to update snapshots with `npm run npx -- -u` ([#16580](https://github.com/jestjs/jest/pull/16580))
- Report untested files without executable code, such as type-only files, with no statements in V8 coverage, instead of as uncovered ([#16699](https://github.com/jestjs/jest/pull/16699))
- Show the original source in V8 coverage HTML reports when the file is not on disk but the source map or the transformer has its contents ([#16666](https://github.com/jestjs/jest/pull/16666))
- Write the V8 coverage report when a source map or a source file is missing, instead of failing the run ([#16666](https://github.com/jestjs/jest/pull/16666))
- Exit unsuccessfully when a requested coverage report cannot be written ([#16595](https://github.com/jestjs/jest/pull/16595))
- Report the right lines with V8 coverage for an untransformed file with a shebang, and for a file that projects transform differently. A file whose transformer returns no source map is now reported with the lines of the compiled code, so its coverage percentages can change ([#16666](https://github.com/jestjs/jest/pull/16666))
- Look up which files already have V8 coverage in a set when collecting coverage for untested files, instead of scanning every test file's results once per file ([#16723](https://github.com/jestjs/jest/pull/16723))
- Print what a test file writes to `process.stdout` together with its result, and stop losing that output with `--forceExit` ([#16755](https://github.com/jestjs/jest/pull/16755))
- Match relative `coverageThreshold` globs correctly when the working directory contains glob characters such as brackets ([#16780](https://github.com/jestjs/jest/pull/16780))
- Update `collect-v8-coverage` to 1.0.4, so a worker no longer keeps the compiled code of every finished test file when `coverageProvider` is `v8` ([#16647](https://github.com/jestjs/jest/pull/16647))
- Update `glob` to v15 ([#16629](https://github.com/jestjs/jest/pull/16629))
- Accept `node-notifier` v11 and v12 as the optional peer dependency ([#16629](https://github.com/jestjs/jest/pull/16629))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Update `@bcoe/v8-coverage` to v1 ([#16629](https://github.com/jestjs/jest/pull/16629))
- Print emoji and other characters outside the BMP correctly in the summary of all failing tests, and print the summary faster ([#16755](https://github.com/jestjs/jest/pull/16755))
- Updated dependencies [[`df58c98`](https://github.com/jestjs/jest/commit/df58c986815fd2f4d691e9440563c0ac72ecf70f), [`df58c98`](https://github.com/jestjs/jest/commit/df58c986815fd2f4d691e9440563c0ac72ecf70f), [`34b949d`](https://github.com/jestjs/jest/commit/34b949da5de268c8755931d053ebd220b19e00ee), [`14f988c`](https://github.com/jestjs/jest/commit/14f988c1a686054f19aacfab28ee3d743854affb), [`a9fa19e`](https://github.com/jestjs/jest/commit/a9fa19e7403eecc8dafabbdf6e7ae55453c35a58), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`5891844`](https://github.com/jestjs/jest/commit/589184460e062b7922c758e4563b7ad46bd25949), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`368911c`](https://github.com/jestjs/jest/commit/368911c4caabaf62c0bd2e162f0d8561d163cb6d), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`72613fe`](https://github.com/jestjs/jest/commit/72613fe08cc45986a70b34cc5d3b8bfd99bd3c4d), [`28c10c2`](https://github.com/jestjs/jest/commit/28c10c23a5bb0a4ddd2c77e904f505b457df79f1), [`873e0be`](https://github.com/jestjs/jest/commit/873e0be4aebf4eb0bd78c78a3d0cd15502563065), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`5390282`](https://github.com/jestjs/jest/commit/53902826d3c89a5921e21360499de4f6d3510416), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`06f9bbd`](https://github.com/jestjs/jest/commit/06f9bbdf1da9ce9ec4fda12faee247492ca662e2), [`873e0be`](https://github.com/jestjs/jest/commit/873e0be4aebf4eb0bd78c78a3d0cd15502563065), [`315bbb5`](https://github.com/jestjs/jest/commit/315bbb585b382b6cdc17e1de56b6c4831667182b), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`3ad0db6`](https://github.com/jestjs/jest/commit/3ad0db6183ebf303a1f41ff3a1d0094ab78c4ab9), [`315bbb5`](https://github.com/jestjs/jest/commit/315bbb585b382b6cdc17e1de56b6c4831667182b), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`2ee1de4`](https://github.com/jestjs/jest/commit/2ee1de4b04dd1360361264ba69bc5b06697e12ce), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`4b4b370`](https://github.com/jestjs/jest/commit/4b4b3704094998de276e6142bd9e9d6961547f7d), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0ef3f19`](https://github.com/jestjs/jest/commit/0ef3f19124bdfa874254e49faa7d4805bb60737c), [`22325f2`](https://github.com/jestjs/jest/commit/22325f2a99dea2d33989673983841973ebb07004)]:
  - jest-worker@31.0.0-next.0
  - @jest/transform@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - @jest/console@31.0.0-next.0
  - @jest/test-result@31.0.0-next.0
  - @jest/types@31.0.0-next.0
  - jest-message-util@31.0.0-next.0
