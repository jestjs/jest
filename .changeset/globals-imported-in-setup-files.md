---
jest-jasmine2: patch
jest-runtime: patch
---

Fix the test globals imported from `@jest/globals` being `undefined` in test files when a `setupFiles` module also imports from `@jest/globals`
