---
jest-util: patch
expect: patch
'@jest/expect-utils': patch
'@jest/get-type': patch
'@jest/snapshot-utils': patch
jest-circus: patch
jest-diff: patch
jest-jasmine2: patch
jest-matcher-utils: patch
jest-message-util: patch
jest-snapshot: patch
pretty-format: patch
---

Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files
