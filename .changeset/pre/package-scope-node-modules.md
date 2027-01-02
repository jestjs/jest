---
jest-resolve: patch
---

Load a package without a `package.json` by its syntax, as Node does. The `"type"` of the project no longer applies to it, so CommonJS packages load in a project with `"type": "module"`, and ES modules in one with `"type": "commonjs"`
