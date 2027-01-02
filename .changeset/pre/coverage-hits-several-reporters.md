---
'@jest/reporters': patch
---

Count hits correctly when a custom reporter extends `CoverageReporter`. With Babel coverage, it shared objects with Jest's own reporter, so both reported too many hits for files that several test files load
