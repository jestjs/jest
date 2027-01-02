---
'@jest/core': patch
'jest-runtime': minor
---

Index the files once for projects that share a root directory and file settings, instead of once per project. The new `Runtime.getHasteMapId` returns the same id for projects that can share a haste map. A cache directory inside `rootDir` hides only its own files, not those of another directory whose path contains or starts with the same text.
