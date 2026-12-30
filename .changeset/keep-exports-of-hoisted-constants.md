---
babel-plugin-jest-hoist: patch
---

Fix an exported constant that a `jest.mock` factory uses, as in `export const value = 1; jest.mock('./a', () => value);`. With CommonJS output, the modules that imported it got `undefined`
