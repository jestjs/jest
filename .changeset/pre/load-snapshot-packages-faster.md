---
jest-message-util: patch
jest-snapshot: patch
'@jest/snapshot-utils': patch
pretty-format: patch
---

Load faster in every test file: import the used functions of `graceful-fs` and `path` by name, which avoids a copy of the whole module, and load `ansi-styles` in `pretty-format` only when `highlight` is on. A test that mocks `fs.existsSync` no longer affects how `jest-snapshot` matches a stored snapshot
