---
jest-config: patch
_:
  pr: 16458
---

Honor an explicit `--config <file>` when the cwd has no discoverable config of its own, instead of failing with "Could not find a config file"
