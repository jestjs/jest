---
'@jest/source-map': patch
---

Format a stack trace without copying every frame, and look for a `sourceMappingURL` comment, and read and parse the map it names, once per worker instead of once per test file
