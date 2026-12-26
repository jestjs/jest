---
jest-runtime: major
---

Decode percent-encoding in a relative or absolute `import` specifier, as Node does: `import './a%20b.mjs'` now loads the file `a b.mjs`, where it failed with a module-not-found error. `jest.unstable_mockModule` decodes its specifier the same way
