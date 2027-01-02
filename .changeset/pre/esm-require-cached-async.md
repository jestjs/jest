---
jest-runtime: patch
---

Throw `ERR_REQUIRE_ASYNC_MODULE` from `require()` of an ES module with top-level `await` that an `import()` has loaded before, as Node does. The call returned the module, and its exports were unreadable while the `await` was pending
