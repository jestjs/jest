---
babel-plugin-jest-hoist: patch
---

Fix `ReferenceError: Cannot access 'base' before initialization` when a `jest.mock` factory uses a constant that reads another variable, as in `const base = 1; const value = {base};`. The plugin now hoists both constants. A constant with `as const`, `satisfies` or `!` around its whole value is now accepted when it is declared below the `jest.mock` call too
