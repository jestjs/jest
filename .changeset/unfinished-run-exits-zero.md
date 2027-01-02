---
'@jest/core': patch
---

Exit with code 1 and print an error if the process ends before the test run finished, for example while Jest still waits for a promise of a custom reporter or `globalTeardown`
