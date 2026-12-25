---
'@jest/transform': patch
---

Use Node's built-in `module.registerHooks()` instead of `pirates` to transform `globalSetup`, `globalTeardown`, runners and test environments
