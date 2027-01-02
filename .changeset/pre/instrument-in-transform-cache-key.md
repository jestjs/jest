---
'@jest/transform': patch
---

Key the transform cache on `instrument`, so a run with coverage no longer reads uninstrumented code cached under a transformer's `getCacheKey` that ignores it
