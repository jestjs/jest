---
'@jest/reporters': patch
jest-watcher: patch
---

Fix the types of `TestWatcher` and `CoverageReporter#getCoverageMap` for CommonJS projects without `esModuleInterop`
