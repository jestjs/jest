---
jest-haste-map: patch
---

Find the files that an ignore pattern accepts inside a directory whose own path the pattern rejects, as with `modulePathIgnorePatterns: ['<rootDir>/packages/(?!keep/)']`. The Node crawler dropped such a directory with everything in it, and the native `find` crawler and Watchman did not. Watch mode now sees such a directory too when it is deleted, moved or changed.
