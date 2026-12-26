---
jest-resolve: patch
jest-runtime: patch
---

Stop serializing `extensionsToTreatAsEsm` on every module format check, and stop copying the whole map of transformed sources on every `resetModules()` when collecting V8 coverage
