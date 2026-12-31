---
babel-plugin-jest-hoist: patch
---

Speed up `babel-plugin-jest-hoist`. A file without a hoisted call is no longer traversed a second time, most statements are rejected before a path is created, and the checks for `@jest/globals` imports and for conditional mocks no longer repeat their work for each mock in a file
