---
'@jest/core': patch
jest-config: patch
---

Keep running when the config file sets `watch` or `watchAll`, instead of failing with "AggregatedResult must be present after test run is complete", and use half of the available cores by default, as `--watch` does. `watchAll` in the config file together with `--onlyChanged`, `--lastCommit`, `--changedSince`, `--changedFilesWithAncestor` or `--onlyFailures` is now an error, as it is with `--watchAll`. `runCLI` from `@jest/core` also rejects these options together with `watchAll: true` in its arguments. `--listTests` and `--collectTests` now turn watch mode off, also with `--watch` or `--watchAll`, so they print the tests and exit. With `--watch` they now print all tests instead of only those related to changed files. A run with `--watch` followed by `--watchAll=false`, which turns watch mode off, now exits with the code of the test run instead of always with 0, and by default uses all available cores but one instead of half
