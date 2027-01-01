---
jest-snapshot: patch
---

Fix `toMatchSnapshot` and `toMatchInlineSnapshot` throwing an error when the property matchers have `expect.objectContaining`, `expect.not.objectContaining` or a custom matcher for an object in an array. Snapshots can change if a custom serializer handled such an object, because it now gets the matcher instead of a mix of the two
