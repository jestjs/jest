# jest-haste-map

## 31.0.0-next.0

### Major Changes

- Crawl with the Node `fs` APIs by default when `haste` is set in the config without `forceNodeFilesystemAPI`, and when `jest-haste-map` is used on its own. `forceNodeFilesystemAPI: false` selects the `find` crawler ([#16726](https://github.com/jestjs/jest/pull/16726))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Stop reporting a duplicate manual mock when each mock sits next to the module it mocks, since both are found by path and neither should be deleted. `haste.throwOnModuleCollision` no longer throws for these either ([#16241](https://github.com/jestjs/jest/pull/16241))
- Fall back to the node crawler when the watchman client fails while a command is pending (for example when `watchman get-sockname` exits with an error), instead of leaving the crawl unsettled so that Jest exits with code 0 without running any tests ([#16566](https://github.com/jestjs/jest/pull/16566))
- Preserve newlines in filenames when discovering tests with native `find` ([#16592](https://github.com/jestjs/jest/pull/16592))
- Read file modification times in the Node crawler without creating a `Date` for each file ([#16767](https://github.com/jestjs/jest/pull/16767))
- Pick up files that change while Jest starts in watch mode. With watchman, the watcher subscribes from the clock of the initial crawl. Without it, the watcher starts before the crawl ([#16725](https://github.com/jestjs/jest/pull/16725))
- Make the `find` crawler skip `node_modules` and VCS directories instead of walking them, stop it from hanging when `find` prints many errors, and match file extensions case-sensitively like the Node `fs` crawler ([#16716](https://github.com/jestjs/jest/pull/16716))
- Skip reading `node_modules` directories in the Node filesystem crawler unless `haste.retainAllFiles` is enabled ([#16744](https://github.com/jestjs/jest/pull/16744))
- Keep the files of the other watch roots when watchman restarts or loses its state for one of several watch roots, instead of dropping them from the haste map until the cache is reset ([#16718](https://github.com/jestjs/jest/pull/16718))
- Track the files inside a directory that is created, moved, renamed, replaced or deleted in watch mode without watchman, instead of missing them until Jest restarts ([#16717](https://github.com/jestjs/jest/pull/16717))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`df58c98`](https://github.com/jestjs/jest/commit/df58c986815fd2f4d691e9440563c0ac72ecf70f), [`df58c98`](https://github.com/jestjs/jest/commit/df58c986815fd2f4d691e9440563c0ac72ecf70f), [`14f988c`](https://github.com/jestjs/jest/commit/14f988c1a686054f19aacfab28ee3d743854affb), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`5891844`](https://github.com/jestjs/jest/commit/589184460e062b7922c758e4563b7ad46bd25949), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`28c10c2`](https://github.com/jestjs/jest/commit/28c10c23a5bb0a4ddd2c77e904f505b457df79f1), [`873e0be`](https://github.com/jestjs/jest/commit/873e0be4aebf4eb0bd78c78a3d0cd15502563065), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`873e0be`](https://github.com/jestjs/jest/commit/873e0be4aebf4eb0bd78c78a3d0cd15502563065), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - jest-worker@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - @jest/types@31.0.0-next.0
  - jest-regex-util@31.0.0-next.0
