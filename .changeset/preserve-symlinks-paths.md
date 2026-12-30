---
'@jest/transform': patch
jest-resolve: patch
jest-util: minor
---

Honor `--preserve-symlinks` and `NODE_PRESERVE_SYMLINKS` in the path given to transformers, and in `module.paths` and `require.resolve.paths`. Recognize every way Node accepts the flag, including `--no-preserve-symlinks`. `jest-util` exports the check as `shouldPreserveSymlinks`
