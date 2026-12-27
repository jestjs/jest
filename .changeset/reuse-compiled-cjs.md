---
'jest-runtime': patch
---

Compile each CommonJS file once per worker instead of once per test file when Node runs with `--experimental-vm-modules`, unless the file can use dynamic `import()`
