---
'@jest/core': patch
'jest-runtime': minor
---

Index the files once for projects that share a root directory and file settings, instead of once per project. The new `Runtime.getHasteMapId` returns the same id for projects that can share a haste map. A cache directory inside `rootDir` no longer hides other directories whose names start the same.
