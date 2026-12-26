---
jest-resolve: patch
jest-runtime: patch
_:
  pr: 16459
---

Warn when a module resolves to a file whose casing differs from the specifier, and suggest similarly named files when a module cannot be found - previously the mismatch was silent on case-insensitive file systems
