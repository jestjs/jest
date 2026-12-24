---
jest-config: patch
---

Treat `undefined` config options as unset and use default values for them. Previously, this would overwrite defaults with `undefined`, causing crashes and other unexpected behavior.

