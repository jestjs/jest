---
'@jest/reporters': patch
babel-plugin-jest-hoist: patch
jest-each: patch
jest-util: patch
jest-watcher: patch
---

Fix errors in the published types. Those of `@jest/reporters`, `jest-util` and `jest-watcher` no longer need `esModuleInterop` or `allowSyntheticDefaultImports`. In `babel-plugin-jest-hoist` and `jest-each`, the Babel and globals parameters had an invalid type, so TypeScript now checks the argument of `each.withGlobal`
