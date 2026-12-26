---
'@jest/reporters': patch
---

Report the right lines with V8 coverage for an untransformed file with a shebang, and for a file that projects transform differently. A file whose transformer returns no source map is now reported with the lines of the compiled code, so its coverage percentages can change
