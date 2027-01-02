---
babel-jest: major
babel-preset-jest: major
jest-snapshot: patch
---

Remove the `babel-preset-current-node-syntax` dependency, whose Babel 7 plugins conflict with Babel 8, and require Babel 7.27 or later
