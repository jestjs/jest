---
create-jest: minor
jest: minor
jest-config: major
---

Load TypeScript configs with Node.js, and remove the built-in support for `ts-node` and `esbuild-register`. `@jest-config-loader` can now name any package or file that exports a function that returns the config, and the `ConfigLoader` type describes that function. `create-jest` writes `jest.config.mts` in packages with `"type": "commonjs"`
