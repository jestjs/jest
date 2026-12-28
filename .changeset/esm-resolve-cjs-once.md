---
jest-resolve: patch
jest-runtime: patch
---

Apply `moduleNameMapper` once to a CommonJS file that an ES module imports, also when Jest looks for its mocks, and do not apply it to an empty module name, which made `automock` fail with patterns such as `^(.*)$`
