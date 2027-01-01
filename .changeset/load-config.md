---
jest: minor
jest-config: minor
---

Add an experimental `loadConfig` function, which loads a config file, its preset and its `projects`, with optional `overrides`. It resolves with a `RawConfig`, whose `options` and `projects` can be changed. `normalize()` of the `RawConfig` resolves with a `NormalizedConfig`, which has the `globalConfig` and `projectConfigs` that Jest would run with. `RawConfig.from` and `NormalizedConfig.from` also take a path or an object with options. In `jest-config`, `readConfigs`, `readConfig`, `readInitialOptions` and `normalize` also take a `cwd`
