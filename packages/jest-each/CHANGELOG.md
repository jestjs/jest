# jest-each

## 31.0.0-next.0

### Major Changes

- Keep a `%` placeholder inside a printed param value (such as `%d` in `{format: '%d/%m'}`) out of the title interpolation, so it is no longer filled with the next value of the row ([#16559](https://github.com/jestjs/jest/pull/16559))
- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Keep a `.` that follows a `$variable` but is not part of its key path, so `v$major.$minor` is no longer printed as `v12` ([#16643](https://github.com/jestjs/jest/pull/16643))

### Patch Changes

- Report an error for `.each` table headings with an empty column, such as `a||b`, and avoid exponential time when parsing headings with many columns ([#16675](https://github.com/jestjs/jest/pull/16675))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Updated dependencies [[`e91be66`](https://github.com/jestjs/jest/commit/e91be6606eaaa1218d23e5cec2be55b4344deab2), [`b29b21c`](https://github.com/jestjs/jest/commit/b29b21c7bf6b3aaec1b23734e63722756a5447f8), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`a6e8d81`](https://github.com/jestjs/jest/commit/a6e8d8170502aa31fc319af86147d5092e6faba5), [`1bf9199`](https://github.com/jestjs/jest/commit/1bf9199d72b69213fb0420cf589ff5e2339b1bf9), [`5c746ca`](https://github.com/jestjs/jest/commit/5c746ca6e113b55fa12ded89313328f93fa91713), [`6c7351a`](https://github.com/jestjs/jest/commit/6c7351af601646eee71f065d79ebd78304768776), [`411d7b6`](https://github.com/jestjs/jest/commit/411d7b65c4da5434d7190c193c5534b208b65e2b), [`74e6593`](https://github.com/jestjs/jest/commit/74e6593d26f4d81e69f7e65afec1f4b4abad1bc2), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`86198a0`](https://github.com/jestjs/jest/commit/86198a0f4d02efef2a9e4d941cd73b53a9878f53), [`4b85fca`](https://github.com/jestjs/jest/commit/4b85fca625bcb71a9b21d43972c3a99a0c717eee), [`4bc7fa5`](https://github.com/jestjs/jest/commit/4bc7fa54635c5a3e67529460ec6946d041d4a329), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7), [`0f40113`](https://github.com/jestjs/jest/commit/0f40113c3fcc41b41bb4ad9fd7ee8157d3fa2fbb), [`c2275e1`](https://github.com/jestjs/jest/commit/c2275e1b93856044c29e654108040e4f5437257b), [`e0c48c2`](https://github.com/jestjs/jest/commit/e0c48c21d776e0fa9b6c1d1cad945673463ec376), [`43b07b0`](https://github.com/jestjs/jest/commit/43b07b063bd0ebb9a1b2e149c9f86fb1c81c4bd7)]:
  - pretty-format@31.0.0-next.0
  - jest-util@31.0.0-next.0
  - @jest/types@31.0.0-next.0
  - @jest/get-type@31.0.0-next.0
  - jest-regex-util@31.0.0-next.0
