---
jest-runtime: patch
---

Fix the test globals imported from `@jest/globals` being `undefined` with custom test runners when a `setupFiles` module also imports from `@jest/globals`
