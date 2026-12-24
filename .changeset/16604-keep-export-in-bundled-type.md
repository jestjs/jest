---
'@jest/console': patch
'@jest/core': patch
'@jest/test-result': patch
jest-matcher-utils: patch
jest-mock: patch
jest-validate: patch
_:
  pr: 16604
---

Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports
