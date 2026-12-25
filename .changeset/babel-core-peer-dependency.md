---
'@jest/core': major
babel-jest: major
jest: major
jest-cli: major
jest-config: major
---

Make `@babel/core` an optional peer dependency instead of a dependency of `jest-config`, so that the default `babel-jest` uses the version your project installs. `babel-jest` now throws an error that explains what to do when `@babel/core` is missing
