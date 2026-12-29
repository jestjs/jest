---
'@jest/transform': patch
---

Resolve the real path of a transformed file with one `lstat` and a `realpath` per directory. Only symlinked files still need a `realpath` of their own. On case-insensitive file systems, a transformer now sees the file name with the case the import used. With the `babel` coverage provider, a file imported with the wrong case is now reported under both names, as it already is with `v8`
