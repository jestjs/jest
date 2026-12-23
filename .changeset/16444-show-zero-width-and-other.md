---
jest-diff: patch
jest-matcher-utils: patch
_:
  pr: 16444
---

Show zero width and other invisible characters (U+200B zero width space, U+FEFF byte order mark, format characters, variation selectors and Hangul fillers) in diffs, so strings which differ only by them no longer look identical
