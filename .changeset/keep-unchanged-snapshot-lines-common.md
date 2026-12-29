---
jest-snapshot: patch
---

Stop reporting unchanged lines as changed in snapshot diffs when their leading spaces are content, for example in a multiline error message or in the output of a custom serializer, and show the change when only leading spaces differ
