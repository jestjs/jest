---
'@jest/reporters': none
'@jest/transform': patch
---

Return `sourceMapPath: null` for code read from the transform cache when the transform wrote no source map, as a fresh transform does, instead of the path of a file that does not exist
