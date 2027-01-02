---
'@jest/transform': patch
---

Refer to the saved source map in transformed code instead of keeping an inline copy, which halves the code each worker holds in memory
