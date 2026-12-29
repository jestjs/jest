---
'jest-runtime': patch
---

Compile Jest's own modules once per worker instead of once per test file when Node runs with `--experimental-vm-modules`
