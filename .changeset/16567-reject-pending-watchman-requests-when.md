---
jest-haste-map: patch
_:
  pr: 16567
---

Reject pending watchman requests when the watchman client emits an error, so a failed watchman crawl falls back to the node crawler instead of leaving Jest to exit with code 0 without running any tests
