---
babel-jest: patch
---

Instrument every file inside `rootDir` for coverage, also when Jest runs from a subfolder: `babel-plugin-istanbul` was given the working directory as its `cwd` and skipped the files outside it
