---
jest-docblock: patch
---

Read a JSON pragma that spans several lines of a docblock, such as `@jest-environment-options`, when a line contains only a bracket, a URL or an `@`, instead of dropping the rest of the value
