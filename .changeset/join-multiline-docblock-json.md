---
jest-docblock: patch
---

Read a JSON pragma that spans several lines of a docblock, such as `@jest-environment-options`, up to its closing bracket, instead of cutting it off at a line with only a bracket, a URL, an `@` or a tab
