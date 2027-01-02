---
jest: minor
jest-config: minor
---

Add an experimental `loadConfig` function, which loads a config file, its preset and its `projects`, with optional `overrides`. It resolves with a `RawConfig`, whose `options` and `projects` can be changed. `normalize()` of the `RawConfig` resolves with a `NormalizedConfig`, which has the `globalConfig` and `projectConfigs` that Jest would run with. `RawConfig.from` and `NormalizedConfig.from` also take an object with options. All three set a missing `NODE_ENV` to `test`, as the `jest` command does, unless `setNodeEnv` is `false`. They take the config file and `cwd` as a path or a `file:` URL. In `jest-config`, `readConfigs`, `readConfig`, `readInitialOptions` and `normalize` also take a `cwd`
