---
'@jest/core': patch
_:
  pr: 16619
---

When `--findRelatedTests` finds no tests, list the paths it skipped because Jest doesn't know them (for example a file outside `roots`), so a pre-commit hook using `--passWithNoTests` no longer passes without saying why
