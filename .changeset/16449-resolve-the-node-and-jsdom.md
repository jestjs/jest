---
jest-config: patch
jest-resolve: patch
_:
  pr: 16449
---

Resolve the `node` and `jsdom` `testEnvironment` shorthands from Jest's own location, so a stale `jest-environment-*` hoisted into the project can no longer shadow the environment Jest is built against
