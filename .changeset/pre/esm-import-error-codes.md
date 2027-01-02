---
jest-runtime: major
---

Report the error codes of Node when an `import` does not resolve: `ERR_MODULE_NOT_FOUND` for a missing file or package, `ERR_UNKNOWN_BUILTIN_MODULE` for an unknown `node:` specifier and `ERR_UNSUPPORTED_ESM_URL_SCHEME` for a URL scheme other than `file:` and `data:`. All three had the code `MODULE_NOT_FOUND`, which stays the code of a failed `require()`
