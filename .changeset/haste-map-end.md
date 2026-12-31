---
jest-haste-map: major
---

Require `end()` in the `IHasteMap` interface. A custom haste map passed through `haste.hasteMapModulePath` should provide this method, which stops the watchers and returns a promise.
