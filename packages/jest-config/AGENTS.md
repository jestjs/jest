# `jest-config` — agent notes

## What lives here

`jest-config` loads a user config file, applies presets, validates, normalizes, and produces the `{globalConfig, projectConfig}` pair that the rest of Jest consumes.

The three load-bearing files:

- `normalize.ts` — one large `normalize()` function with a switch over every option, plus preset merging, deprecation routing, and `<rootDir>` resolution.
- `readConfigFileAndSetRootDir.ts` — multi-format loader (`.js`/`.ts`/`.mts`/`.cts`/`.mjs`/`.cjs`/`.json`). See "Node or a config loader loads TypeScript configs" below.
- `ValidConfig.ts` — example shape consumed by `jest-validate`. `initialOptions` (full) and `initialProjectOptions` (project subset). The diff between them is what determines which options are global-only.

`index.ts` is the public API (`readConfig`, `readConfigs`, `loadConfig`, `defineConfig`, `mergeConfig`) plus the global/project split. `Defaults.ts`, `Deprecated.ts`, `Descriptions.ts` are option-keyed tables. `utils.ts` carries `replaceRootDirInPath` / `replaceRootDirTags`.

## Adding or changing a config option

Every option lives in multiple places. Touch all of them or validation/help/docs will lie:

1. **Type**: add to `Config.InitialOptions` / `Config.GlobalConfig` / `Config.ProjectConfig` in `packages/jest-types/src/Config.ts`.
2. **Schema**: add to `initialOptions` in `ValidConfig.ts` (and `initialProjectOptions` if project-level). Use `multipleValidOptions(a, b, ...)` to declare alternative valid shapes.
3. **Default**: add to `Defaults.ts`.
4. **Normalization**: add a `case 'optionName':` to the big switch in `normalize.ts`. An option without a case is dropped: the switch has no `default`, so its value becomes `undefined`. A passthrough option goes in the list of cases that ends in `value = oldOptions[key]`; an option that needs transformation (e.g. `<rootDir>` substitution, path resolution) gets its own case.
5. **Global vs project split**: in `index.ts`'s `readConfig`, copy the value into the `globalConfig` object literal (the one returned to the rest of Jest) and/or the `projectConfig` literal. Search for an existing similar option's name to find the spot.
6. **Description**: add to `Descriptions.ts` for `--help`.
7. **Deprecating**: add a message function to `Deprecated.ts`. `jest-validate` walks the user's config against this map and emits warnings.
8. **Docs**: add an entry to `docs/Configuration.md`.

Skipping step 5 is the most common mistake: the option lives in the type, validates, and normalizes, but never reaches the runtime.

## Hard rules

### Node or a config loader loads TypeScript configs

Node loads `.ts`, `.cts` and `.mts` configs itself, so `.mts` is always ESM, `.cts` is always CommonJS, and `.ts` follows the package's `type`. Don't add a fallback to another tool: it would run the config twice.

A `@jest-config-loader` docblock pragma names a package or file that loads the config instead of Node. It must export a function (the `ConfigLoader` type) that gets the config's path and the JSON from `@jest-config-loader-options`, and returns the config. Jest has no built-in loaders.

### Project-only config can't carry global-only options

Options keyed in `VALID_CONFIG` but not in `VALID_PROJECT_CONFIG` are global-only. Putting one in a `projects: [{...}]` entry emits the "not supported in an individual project configuration" warning (not the generic "probably a typing mistake" warning). That distinction is set up via `unknownProjectOption` and `GLOBAL_ONLY_OPTIONS = VALID_CONFIG \ VALID_PROJECT_CONFIG`.

Recent moves (#16132, #16133): `silent`, `verbose`, `collectCoverage`, `coverageProvider` are now valid at the project level too. When a user reports a "should be project-level" complaint, check whether it's actually global-only or just unimplemented.

### Preset re-evaluation is intentional

`normalize.ts` deletes `require.cache[require.resolve(presetModule)]` before requiring the preset, so multi-project configs see fresh state per project. Don't memoize this without thinking about the `projects` case.

Preset resolution order: if the value is relative/absolute, take it as-is; otherwise look up `<value>/jest-preset` via `Resolver.findNodeModule`. Both `jest-preset.js` and `jest-preset.json` are valid file names.

### `<rootDir>` substitution

`replaceRootDirInPath(rootDir, p)` is the only correct way to substitute. It also normalizes path separators on Windows. Don't `string.replace('<rootDir>', ...)` directly — Windows regex/path interaction will bite.

For glob/regex patterns specifically there's a separate path: `replaceRootDirTags` walks objects and `replacePathSepForRegex` handles the regex side.

## Flow

```
readConfigs(argv, projectPaths)
  → loadConfigs(...)                     what is loaded, for the root and every project
    → resolveConfigPath(...)             find file
    → readConfigFileAndSetRootDir(...)   load + parse (multi-format)
    → loadOptions                        which options the config has, in the shape of a config file
      → validateOptions                  the options as written, without the preset
      → setFromArgv(options, argv)       CLI overrides
      → setupPreset (if `preset` set)    validates the options of the preset, and merges them
      → expandProjects                   globs in `projects`, only in the root
  → normalizeConfigs(...)                for the root and every project, loads no config or preset
    → normalizeOptions                   the big switch: defaults, absolute paths, resolved modules
    → split into {globalConfig, projectConfig}
```

The "single project vs multi-project" distinction is made in `loadConfigs`. `readConfig` and `normalize` run both stages for one config.

## Public helpers

- `defineConfig(config)` — pure type-helper, returns `config` unchanged. Exists so users get autocompletion without an explicit `as Config.InitialOptions`. Supports object / promise / function / async-function forms via overloads.
- `mergeConfig(defaults, overrides)` — `deepmerge.all([defaults, overrides])`. **Rejects function configs at runtime** (`TypeError: Cannot merge config in form of callback`). Don't try to make it accept functions — the merge has to inspect properties, and a function is opaque until called.
- `loadConfig({config, cwd, overrides, setNodeEnv})` — resolves with a `RawConfig`, which has a copy of what `loadConfigs` gave, and one `RawConfig` per project. `RawConfig.normalize()` passes the options to `normalizeConfigs`, so there is one pipeline. Keep it that way: a step that changes what a run gets belongs in one of the two stages, not in `RawConfig`. Code that they reach must use the `cwd` that it gets, and not `process.cwd()`.

## Tests

The TypeScript-config integration tests run through their own config and aren't part of the default `yarn jest` run — invoke `yarn test-ts` for `jest.config.ts.mjs`. `e2e/read-initial-options/` carries one fixture per supported extension (including `mts-config/`); `e2e/__tests__/readInitialOptions.test.ts` and `typescriptConfigFile.test.ts` exercise the `@jest-config-loader` docblock pragma.
