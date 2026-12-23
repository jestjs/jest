---
'@jest/reporters': patch
'@jest/test-result': patch
jest-circus: patch
jest-runtime: patch
_:
  pr: 16554
---

Compile CommonJS modules with `vm.Script` on Node versions before 22, where `vm.compileFunction` skips V8's compilation cache, so each test file no longer recompiles every module it loads
