---
'@jest/transform': patch
---

Resolve the real path of a transformed file with one `lstat` and a `realpath` per directory. Only symlinked and missing files get a `realpath` of their own. If a file system accepts several spellings of a file name, such as a different case, a transformer now sees the one the import used, and `babel` coverage can list the file twice, as `v8` does
