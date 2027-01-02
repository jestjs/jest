---
expect: patch
---

Compare all fields of an error's `cause` in `toThrow` when several fields share an object. A test that omits one of those fields from the expected error can now fail.
