# babel-jest

## 31.0.0-next.0

### Major Changes

- Instrument every file Jest selects for coverage: `babel-plugin-istanbul` skipped the files outside the working directory, which lost coverage when Jest ran from a subfolder, the files outside `rootDir` when Jest itself instrumented them, and the files below a `node_modules` folder ([#16724](https://github.com/jestjs/jest/pull/16724))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`34b949d`](https://github.com/jestjs/jest/commit/34b949da5de268c8755931d053ebd220b19e00ee), [`a9fa19e`](https://github.com/jestjs/jest/commit/a9fa19e7403eecc8dafabbdf6e7ae55453c35a58), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`40d6f4c`](https://github.com/jestjs/jest/commit/40d6f4c5563fd7d4593992975ff19748ae6c9446), [`72613fe`](https://github.com/jestjs/jest/commit/72613fe08cc45986a70b34cc5d3b8bfd99bd3c4d), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`5390282`](https://github.com/jestjs/jest/commit/53902826d3c89a5921e21360499de4f6d3510416), [`06f9bbd`](https://github.com/jestjs/jest/commit/06f9bbdf1da9ce9ec4fda12faee247492ca662e2), [`315bbb5`](https://github.com/jestjs/jest/commit/315bbb585b382b6cdc17e1de56b6c4831667182b), [`5923c2e`](https://github.com/jestjs/jest/commit/5923c2ea7f45adce8f8825cec0bcb37fa503a5b4), [`04b0490`](https://github.com/jestjs/jest/commit/04b0490297bc7413b055163e62a8f343b12ddcdb), [`315bbb5`](https://github.com/jestjs/jest/commit/315bbb585b382b6cdc17e1de56b6c4831667182b), [`08e3f5e`](https://github.com/jestjs/jest/commit/08e3f5e7925e32fff121921ea715a51dd26083fd), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`1b7ede9`](https://github.com/jestjs/jest/commit/1b7ede9d1795ea28abaf88acfb1b0ad524c96f09), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0ef3f19`](https://github.com/jestjs/jest/commit/0ef3f19124bdfa874254e49faa7d4805bb60737c)]:
  - @jest/transform@31.0.0-next.0
  - babel-preset-jest@31.0.0-next.0
