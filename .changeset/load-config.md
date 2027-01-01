---
jest: minor
jest-config: minor
---

Add an experimental `loadConfig` function, which loads a config file and the config files of its `projects`. It resolves with a `RawConfig`, whose `options` and `projects` can be changed. `normalize()` of the `RawConfig` resolves with the `globalConfig` and `projectConfigs` that Jest would run with. In `jest-config`, `readConfigs`, `readConfig`, `readInitialOptions` and `normalize` also take a `cwd`
