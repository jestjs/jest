---
'@jest/transform': patch
---

Use Node's built-in `module.registerHooks()` instead of `pirates` to transform `globalSetup`, `globalTeardown`, runners and test environments. CommonJS files can still `require` a transformed file without its extension, such as `helper.ts` through `./helper`
