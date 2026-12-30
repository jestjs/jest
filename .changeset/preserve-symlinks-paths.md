---
'@jest/transform': patch
jest-resolve: patch
jest-util: minor
---

Honor `--preserve-symlinks` and `NODE_PRESERVE_SYMLINKS` in the path given to transformers, and in `module.paths` and `require.resolve.paths`. Also recognize `--preserve_symlinks`, a quoted flag in `NODE_OPTIONS` and `--no-preserve-symlinks`. `jest-util` exports the check as `shouldPreserveSymlinks`
