---
jest-runner: patch
jest-runtime: patch
---

Send the locations in Babel coverage from each worker once per file instead of for every test file, which uses less CPU and memory
