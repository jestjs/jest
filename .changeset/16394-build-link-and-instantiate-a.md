---
jest-runtime: patch
_:
  pr: 16394
---

Build, link and instantiate a graph containing top-level await in the synchronous walk, deferring only its evaluation, so two concurrent `import()`s of modules that share a dependency no longer fail with `request for '<dep>' can not be resolved on module '<importer>' that is not linked`
