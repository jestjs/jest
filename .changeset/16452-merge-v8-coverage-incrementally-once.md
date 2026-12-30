---
'@jest/core': patch
'@jest/reporters': patch
_:
  pr: 16452
---

Group V8 coverage results by URL and compiled code as they arrive, keeping each distinct result once with a count and merging once per script at the end, and clear `v8Coverage` from test results after reporters have seen them, so duplicated raw V8 coverage is not retained on large codebases with `--coverageProvider=v8`
