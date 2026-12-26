---
jest-circus: patch
jest-jasmine2: patch
jest-runner: patch
'@jest/test-result': patch
---

Keep values such as `Map`, `Set`, `Date`, `RegExp`, `NaN` and `Infinity` in `failureDetails`, where reporters received `{}` or `null`
