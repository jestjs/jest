---
'@jest/transform': patch
jest-resolve: patch
jest-util: minor
---

Honor `--preserve-symlinks` and `NODE_PRESERVE_SYMLINKS` in the path given to transformers, and in `module.paths` and `require.resolve.paths`. `jest-util` exports the check as `shouldPreserveSymlinks`
