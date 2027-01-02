# @jest/diff-sequences

## 31.0.0-next.0

### Major Changes

- Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))

### Patch Changes

- Compare sequences with fewer function calls and branches. Finding the common lines after 40% of 2,000 lines are deleted takes 2.8 ms instead of 4.1 ms, and comparing two unrelated texts of 8,000 characters takes 363 ms instead of 464 ms ([#16817](https://github.com/jestjs/jest/pull/16817))
- Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
