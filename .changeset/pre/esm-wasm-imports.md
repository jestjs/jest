---
jest-runtime: patch
---

Link and evaluate the modules that a WebAssembly module imports as part of the importing graph. A module that only a `.wasm` file imported failed with `ERR_VM_MODULE_STATUS`, and one that was also imported later could be read before it had run
