---
jest-haste-map: patch
_:
  pr: 16566
---

Fall back to the node crawler when the watchman client fails while a command is pending (for example when `watchman get-sockname` exits with an error), instead of leaving the crawl unsettled so that Jest exits with code 0 without running any tests
