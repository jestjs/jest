---
jest-circus: patch
jest-jasmine2: patch
jest-runner: patch
---

Limit the `failureDetails` of a test to about 100,000 values, also when tests run in band. The first value over the limit, and binary data over 100,000 bytes, become `[Truncated]`. Values that cannot be copied, such as a detached `ArrayBuffer`, become `[Could not be copied]`
