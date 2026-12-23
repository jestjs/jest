---
'@jest/transform': minor
_:
  pr: 16448
---

Add an opt-in `cacheKeyDependsOnOtherFiles` flag so a transformer whose cache key depends on files other than the file being transformed is asked for a fresh key on every transform instead of being served the in-process cached result
