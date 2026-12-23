---
'@jest/reporters': patch
_:
  pr: 16447
---

Transform untested files with the `v8` coverage provider too, so a file that is erased by its transformer (a TypeScript file that only exports types, or a module that only has `export {}`) is reported with no statements instead of every line being reported as uncovered, matching the `babel` coverage provider
