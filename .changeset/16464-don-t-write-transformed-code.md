---
'@jest/transform': patch
_:
  pr: 16464
---

Don't write transformed code to the cache directory when `cache` is disabled (e.g. `--no-cache`), unless it replaces an existing entry; source maps are still written
