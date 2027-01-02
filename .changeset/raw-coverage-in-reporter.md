---
'@jest/reporters': minor
---

Add `unstable_getRawCoverage` and `unstable_addRawCoverage` to `CoverageReporter`. They give out the coverage of a run before it is converted, and add it to another reporter, so that the coverage of several runs can be merged. The format can change in any release
