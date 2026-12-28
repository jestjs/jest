---
'@jest/transform': patch
_:
  pr: 16616
---

Include the transformer file's contents in the default transform cache key, so editing a transformer without its own `getCacheKey` invalidates previously transformed output
