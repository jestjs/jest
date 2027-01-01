---
'@jest/core': minor
'@jest/transform': minor
jest-haste-map: patch
---

Remove the caches of projects that haven't been used for 30 days from `cacheDirectory`. A transform cache file that is removed while Jest reads or writes it no longer fails the run. The new `getTransformCacheDirectory(config)` returns the directory of a project's transform cache
