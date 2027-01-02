---
'@jest/environment': major
'@jest/schemas': major
'@jest/types': major
jest-config: major
jest-runtime: major
---

Remove the `sandboxInjectedGlobals` option. `jest-environment-node` and `jest-environment-jsdom` run tests with an ordinary global object, where reading a global is as fast as reading an injected one
