---
jest-snapshot: patch
---

Fix `toMatchSnapshot` and `toMatchInlineSnapshot` throwing an error when the property matchers have `expect.objectContaining`, `expect.not.objectContaining` or a custom matcher for an object in an array
