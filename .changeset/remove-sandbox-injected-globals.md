---
'@jest/environment': major
'@jest/schemas': major
'@jest/types': major
jest-config: major
jest-runtime: major
---

Remove the `sandboxInjectedGlobals` option. Reading a global in a test file is as fast as reading an injected one now that `jest-environment-node` and `jest-environment-jsdom` run tests with an ordinary global object
