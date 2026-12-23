---
'@jest/transform': patch
jest-config: major
---

Stop transforming files with `babel-jest` by default. `transform` defaults to `{}`, and `jest-config` no longer depends on `babel-jest` and `@babel/core`
