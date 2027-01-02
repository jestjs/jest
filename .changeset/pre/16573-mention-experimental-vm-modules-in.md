---
jest-runtime: patch
_:
  pr: 16573
---

Mention `--experimental-vm-modules` in the `ERR_REQUIRE_ESM` error message, so users on Node v24.9+ know the flag is required to `require()` ES modules
