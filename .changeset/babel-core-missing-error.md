---
'@jest/core': patch
babel-jest: patch
jest-cli: patch
---

Throw an error that explains what to do when `babel-jest` cannot find `@babel/core`, and declare `@babel/core` as an optional peer dependency in `jest-cli` and `@jest/core` so that `jest-config` gets the version your project installs
