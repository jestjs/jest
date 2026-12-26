---
jest-config: patch
_:
  pr: 16471
---

Fix `--config <file>` throwing "Could not find a config file" when `cwd` has no discoverable config of its own (regression in 30.5.1)
