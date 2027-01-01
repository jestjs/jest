---
jest: minor
jest-config: minor
---

Add an experimental `loadConfig` function, which resolves with the `globalConfig` and `projectConfigs` that Jest would run with. It takes the path of a config file (`config`), the directory to start from (`cwd`), or both. In `jest-config`, `readConfigs`, `readConfig`, `readInitialOptions` and `normalize` also take a `cwd`
