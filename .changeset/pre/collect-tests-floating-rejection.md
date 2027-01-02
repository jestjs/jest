---
jest-circus: patch
---

Do not crash with `--collectTests` when a promise is rejected while a test file loads. The rejection is not reported, because a test could handle it
