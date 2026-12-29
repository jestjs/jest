---
jest-jasmine2: patch
jest-runtime: patch
---

Fix the test globals imported from `@jest/globals` being `undefined` with `jest-jasmine2` and custom test runners when a `setupFiles` module also imports from `@jest/globals`. With `jest-jasmine2`, these imports now keep the original globals if a `setupFilesAfterEnv` file replaces one, as with `jest-circus`
