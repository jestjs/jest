---
'@jest/reporters': patch
'@jest/test-result': patch
'@jest/test-sequencer': patch
babel-plugin-jest-hoist: patch
jest: patch
jest-cli: patch
jest-resolve-dependencies: patch
jest-util: patch
jest-validate: patch
---

Declare every dependency that the published types use. `jest` now also declares `jest-config`, which it loads at runtime
