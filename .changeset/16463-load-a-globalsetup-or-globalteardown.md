---
'@jest/core': patch
_:
  pr: 16463
---

Load a `globalSetup` or `globalTeardown` file that is an ES module as one, so `import.meta` works in it - including in TypeScript hooks treated as ESM through `extensionsToTreatAsEsm`
