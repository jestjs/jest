---
jest-runtime: major
---

Run a CJS module that throws when imported from ESM only once. A later `import` of it rethrows the same error, as in Node, where the module ran again on every import
