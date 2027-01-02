---
id: upgrading-to-jest31
title: From v30 to v31
---

Upgrading Jest from v30 to v31? This guide aims to help refactoring your configuration and tests.

:::info

See [changelog](https://github.com/jestjs/jest/blob/main/CHANGELOG.md#3100) for the full list of changes.

:::

:::note

Upgrading from an older version? You can see the upgrade guide from v29 to v30 [here](/docs/upgrading-to-jest30).

:::

## Compatibility

- The minimum TypeScript version is now 5.7. Update TypeScript if you use type definitions of Jest or any of its packages.
- Jest 31 drops support for Node 18, 20 and 25. The supported versions are `^22.22.2 || ^24.15.0 || >=26.0.0`. Ensure your environment is using a compatible Node release before upgrading.

## Configuration Changes

### TypeScript config files

Node.js now loads `jest.config.ts` and `jest.config.cts` itself. Jest no longer uses `ts-node` when Node.js can't load the file, and `ts-node` and `esbuild-register` are no longer built in. If your config fails to load, first try to change it so that Node.js can run it:

- For ESM syntax in a package with `"type": "commonjs"`, rename the file to `jest.config.mts`. In `jest.config.cts`, use `module.exports` instead of `export default`.
- Add the file extension to relative imports, such as `./jest.base.config.ts`.
- In ESM syntax, add it also to imports of files in packages without `exports`, such as `next/jest.js` instead of `next/jest`.
- In ESM syntax, use `import.meta.dirname` instead of `__dirname`, and `createRequire(import.meta.url)` from `node:module` instead of `require`.
- Use `import type` for types, such as `import type {Config} from 'jest'`.
- Replace enums and other TypeScript features that generate code.

If Node.js can run the config, delete `@jest-config-loader ts-node` or `@jest-config-loader esbuild-register` and its options from the first comment of the file.

Otherwise, write a [config loader](/docs/configuration#config-loaders). This one uses `ts-node`:

```js title="jest-config-loader.cjs"
const {register} = require('ts-node');

const load = async (configPath, options) => {
  const service = register({
    ...options,
    compilerOptions: {
      ...options.compilerOptions,
      module: 'CommonJS',
      // Ignores the value in `tsconfig.json`, which may not work with CommonJS.
      moduleResolution: null,
    },
    moduleTypes: {'**': 'cjs'},
  });
  try {
    const module = require(configPath);
    const config = module.default ?? module;
    // Call the function here, since it may load more TypeScript files.
    return typeof config === 'function' ? await config() : config;
  } finally {
    service.enabled(false);
  }
};

// Jest reads the configs of several projects at the same time. Load them one
// by one, since `ts-node` would compile a file twice if it is registered twice.
let previous = Promise.resolve();
module.exports = (configPath, options) => {
  const config = previous.then(() => load(configPath, options));
  previous = config.catch(() => {});
  return config;
};
```

Then set it in the first comment of the config. Options for `ts-node` can stay in `@jest-config-loader-options`.

```ts title="jest.config.ts"
/** @jest-config-loader ./jest-config-loader.cjs */
```

For `esbuild-register`, use this loader. The options are then those of esbuild.

```js title="jest-config-loader.cjs"
const {register} = require('esbuild-register/dist/node');

const load = async (configPath, options) => {
  const {unregister} = register(options);
  try {
    const module = require(configPath);
    const config = module.default ?? module;
    return typeof config === 'function' ? await config() : config;
  } finally {
    unregister();
  }
};

// Jest reads the configs of several projects at the same time. Load them one
// by one, so that each config is compiled with its own options.
let previous = Promise.resolve();
module.exports = (configPath, options) => {
  const config = previous.then(() => load(configPath, options));
  previous = config.catch(() => {});
  return config;
};
```

With several projects, use the same loader file for all of them. A copy in each package doesn't wait for the other copies.

With these loaders, a config that exports a function can't read another config that uses the same loader, for example with `readInitialOptions` from `jest-config`. The two would wait for each other, and Node.js would exit with code 0 without running any tests.

### `ci` in the config file

Jest now reads `ci` from the config file. Before, only the `--ci` flag worked, and a `ci` value in the config even turned off the CI detection. With `ci: true`, a test with a new snapshot now fails, and Jest does not write the snapshot. Run Jest with `--ci=false` or `--updateSnapshot` to write it.

### Options set to `undefined`

An option that is set to `undefined` now keeps the value of the preset, or the default value. Before, it removed that value. To remove the `testMatch` of a preset, for example to use `testRegex`, set `testMatch: null`.

### Values of boolean options

Boolean options such as `--ci` and `--coverage` now fail for a value other than `true` or `false`. Jest 30 read every other value as `false`, so `--ci=1` turned `ci` off. An empty value, such as `--ci=$CI` with a variable that isn't set, still means `false`. A property, such as `--coverage.enabled=false`, is an error too, and so is any value after `--no-`, such as `--no-ci=true`, which Jest 30 ignored.

### Command-line values that cannot be read

`--coverageThreshold`, `--globals`, `--haste`, `--moduleNameMapper`, `--testEnvironmentOptions` and `--transform` now fail if the value is not a JSON object. Jest 30 ignored most such values and ran without the option. Number options such as `--testTimeout` and `--seed` now fail for a value that is not a number.

### `--bail` with a number

`--bail=<n>` now stops the run once `n` tests have failed, like the [`bail`](/docs/configuration#bail-number--boolean) option. In Jest 30 the number turned `--bail` off. `--bail <n>` works too; Jest 30 used that number as a test path pattern. If you want the pattern, put it before `--bail`. Other values, such as `--bail=oops` and an empty `--bail=`, are an error.

### Invalid `coverageThreshold` values

Jest now fails if `coverageThreshold` has something it cannot check: a metric that does not exist (`line` instead of `lines`), a value that is not a number or is above 100, or a number where an object of metrics belongs. Jest 30 ignored most of these, so the run passed without checking the threshold.

### Invalid options in a preset

Jest stops with an error if an option from a [`preset`](/docs/configuration#preset-string) has the wrong type, as it does for your own config. Jest 30 used the value anyway, so `clearMocks: 'false'` in a preset turned `clearMocks` on.

The error names the preset. If you can't change it, set the option in your config: Jest doesn't check options that your config replaces. It still checks options that your config adds to: `globals`, `moduleNameMapper`, `modulePathIgnorePatterns`, `setupFiles`, `setupFilesAfterEnv` and `transform`.

A preset that exports a function or an array is now an error too. Jest 30 ignored what it exported. Export an object with the options instead.

### Invalid `coverageProvider`, `shard`, `testFailureExitCode` and `workerIdleMemoryLimit` values

These values now stop the run with an error:

- A [`coverageProvider`](/docs/configuration#coverageprovider-string) other than `babel` and `v8`. With `V8`, Jest 30 collected no coverage, and any `coverageThreshold` passed.
- `--shard` values with extra parts, such as `2//2` or `1/x/2`. Jest 30 ignored those parts.
- A [`testFailureExitCode`](/docs/configuration#testfailureexitcode-number) that isn't a whole number from 0 to 255. On Linux and macOS, 256 becomes 0, so a failed run looked like it passed.
- A [`workerIdleMemoryLimit`](/docs/configuration#workeridlememorylimit-numberstring) that is negative, more than 100%, comes to less than 2 bytes (except `0`) or has extra characters. Jest 30 read `50MB2` as 50 bytes, and both `150%` and `1.5` as all of the memory.

### A `"jest"` key that points to a linked directory

A `"jest"` key in `package.json` that is a path has to point to a config file. Jest 30 already failed for a directory, but not for a symbolic link to one: it loaded the `main` file of the package there. Jest 31 fails with a validation error for both. This can break a shared config package that your package manager links into `node_modules`. Add the name of the file to the path, for example `"./node_modules/@org/jest-config/index.js"`. If that config has a relative `rootDir`, add one `../` to it, because it now resolves from the directory of the file.

### Linked directories in `projects`

[`projects`](/docs/configuration#projects-arraystring--projectconfig) now accepts a directory that is a symbolic link. Jest 30 left it out without a message, or failed if it was the only project. A glob such as `<rootDir>/packages/*` now matches these directories too, so more tests can run:

- If the glob also matches the target of the link, the tests in that directory run twice.
- If there is no config and no `package.json` in the linked directory, Jest looks in the parent directories of the link, as it does for any other directory. The root of your repository can then become a project, or Jest fails because two projects have the same config.

To leave out a link, exclude it from the glob, for example with `<rootDir>/packages/!(docs)` for a link named `docs`, or list the projects one by one.

### `sandboxInjectedGlobals` was removed

Jest 31 has no `sandboxInjectedGlobals` option. It made reads of globals such as `Math` faster in a test file. `jest-environment-node` and `jest-environment-jsdom` now run tests with an ordinary global object, so those reads are fast without it. Remove the option from your configuration. Jest warns if your configuration still sets it.

Reads of globals are still slow in an environment with a [contextified](https://nodejs.org/api/vm.html#what-does-it-mean-to-contextify-an-object) global object. If you have a custom environment that passes an object to `vm.createContext()`, pass `vm.constants.DONT_CONTEXTIFY` instead, and set your globals on the object it returns. If you use `@jest/environment-jsdom-abstract`, update jsdom to 31.3.0 or later.

The option also gave each module the value that a global had when the module was loaded. If a test replaces a global that was in the list, such as `globalThis.Math`, modules that are already loaded now see the replacement.

## Test Runner Behavior Changes

### The global object in `jest-environment-node`

Tests now run with an ordinary global object, like the one in Node itself. Reading a global is much faster, and assigning to a variable that was never declared throws a `ReferenceError` in strict mode, as it does outside of Jest. To fix such an error, declare the variable or set it on `globalThis`. On Node 26, Jest 30 already threw this error. On older Node versions, it created a global.

In strict mode, assigning to a global that has only a getter now throws a `TypeError`. Before, Jest ignored the assignment. To replace such a global, use `Object.defineProperty`, or define it with a setter.

### Dots after a `$variable` in `.each` titles

A `.` that follows a `$variable` and is not part of its key path stays in the title. `v$major.$minor` gives `v1.2`, where Jest 30 gave `v12`.

Snapshots of these tests are stored under the new title. Run Jest with `-u` to update them.

### Dotted keys and partial matches in `.each` titles

Jest now uses the longest matching row key, including literal dots, before following a nested path. For the row `{user: {name: 'Lin'}, 'user.name': 'Sam'}`, `$user.name` gives `Sam`, where Jest 30 gave `Lin`. Rename the dotted key to keep using the nested value.

A key no longer matches if the next character is an ASCII letter, a digit or an underscore. With only a `user` key, `$users` stays in the title. Likewise, with only a `'user.name'` key, `$user.names` stays in the title. Jest 30 printed the whole row in both cases.

Snapshots of affected tests are stored under the new title. Run Jest with `-u` to update them.

### `%` inside values in `.each` titles

A `%` inside a printed value no longer counts as a placeholder. `test.each([[{format: '%d/%m'}, '25/12']])('%p as %s', …)` gives `{"format": "%d/%m"} as 25/12`, where Jest 30 gave `{"format": "NaN/%m"} as %s`.

Two other titles change. `%c` stays in the title and does not use up a value, and a second `%#` is replaced with the index instead of adding values to the end (see [Repeated index placeholders](#repeated-index-placeholders-in-each-titles)).

Snapshots of these tests are stored under the new title. Run Jest with `-u` to update them.

### Repeated index placeholders in `.each` titles

Every `%#`, `%$` and `$#` in a title is now replaced, not just the first. With the row `{a: 'x'}`, `'$# $a, again $#'` gives `0 x, again 0`, where Jest 30 gave `0 x, again $#`. A `$#` inside a value stays as it is: with the row `{a: 'issue $#1'}`, `'$a, row $#'` gives `issue $#1, row 0`, where Jest 30 gave `issue 01, row $#`.

Snapshots of these tests are stored under the new title. Run Jest with `-u` to update them.

### Invalid test path patterns

Test path patterns are regular expressions, so globs such as `jest '**/*.test.js'` and patterns such as `jest 'a('` are not valid. They now fail, also with `--testPathPatterns`. Jest 30 printed a message and ran all tests, which with `--updateSnapshot` also updated every snapshot.

To use a glob, pass it to `--testMatch`. It has to match the absolute path, so start it with `**/` or `<rootDir>/`:

```bash
# Instead of `jest 'src/**/*.test.js'`
jest --testMatch '<rootDir>/src/**/*.test.js'
```

### `--testLocationInResults` columns

`column` is 1-indexed with every test runner. With `jest-jasmine2` it was 0-indexed in Jest 30.

### `expect.assertions` in concurrent tests

With `jest-circus`, every `test.concurrent` test has its own assertion count for `expect.assertions()` and `expect.hasAssertions()`. In Jest 30, tests that ran at the same time shared one count, so a concurrent test that calls `expect.hasAssertions()` but makes no assertion could pass. It now fails.

An assertion counts for a concurrent test only if it runs in the async context of that test. A callback of something created in `beforeAll`, such as the request handler of an HTTP server, can run outside that context. An assertion there doesn't count for the concurrent test, so its `expect.assertions()` check can fail. To fix this, collect the value in the callback and assert on it in the test.

### Assertions in `beforeAll` and `afterAll`

With `jest-circus`, assertions in `beforeAll` and `afterAll` hooks, and outside of tests, no longer count for `expect.assertions()` and `expect.hasAssertions()`. In Jest 30 they counted for the next test that ran, so the same test could pass alone and fail with the rest of its file. If a test counts such an assertion in `expect.assertions()`, lower the number. A test that calls `expect.hasAssertions()` needs an assertion of its own. Assertions in `beforeEach` still count.

`numPassingAsserts` in the test results, which reporters can read, leaves out these assertions too.

In the same way, `expect.assertions()` and `expect.hasAssertions()` in a `beforeAll` or `afterAll` hook now check the hook itself. In Jest 30 they applied to the next test. To check each test, call them in `beforeEach`.

### Invalid `maxWorkers` values

[`maxWorkers`](/docs/configuration#maxworkers-number--string) must be a whole number or a percentage up to 100%. Jest 30 read `2foo` as 2, `125%` as 125 workers and `-1` or `foo` as 1. These values now stop the run with an error.

### Unknown names in `--selectProjects`

Jest stops with an error if [`--selectProjects`](/docs/cli#--selectprojects-project1--projectn) has a name that no project has. Jest 30 ran the projects that did match and ignored the other names, so a typo could leave tests out of a run that passed.

A path after the names counts as a name too, for example if you add one to a script that runs `jest --selectProjects unit`. Put `--` before the path: `jest --selectProjects unit -- path/to/test`.

### `beforeEach` and `afterEach` in concurrent tests

With `jest-circus`, `beforeEach` and `afterEach` hooks run for every `test.concurrent` test. Jest 30 skipped them without a warning. This includes hooks in `setupFilesAfterEnv` files. If a `beforeEach` hook calls `expect.hasAssertions()`, a concurrent test that makes no assertion now fails.

The hooks of tests that run at the same time overlap. If a concurrent test now fails, check its hooks for state that other tests use, such as a variable that `beforeEach` assigns, a database that `afterEach` clears, a call to `jest.clearAllMocks()`, or a call to `jest.useFakeTimers()`. Use `test` instead of `test.concurrent` for a test that needs such a hook.

A library can add such a hook too. If it registers an `afterEach` when you import it, for example to clean up automatically, that hook now runs while other concurrent tests are still running, and it can remove what they use.

### Hooks after a failed `beforeAll`

When a `beforeAll` hook fails, Jest marks the tests it applies to as failed without running them. With `jest-circus`, this includes a wrong number of assertions after `expect.assertions()` or `expect.hasAssertions()`, and Jest no longer runs the hooks that would only have prepared or cleaned up after those tests:

- the `beforeAll` hooks after it, in the same block
- the `beforeAll` and `afterAll` hooks of nested blocks
- the `afterEach` hooks

`afterAll` hooks of the same block and of the blocks around it still run. If one of them uses something that a later `beforeAll` hook creates, check that it exists first.

A block that retries with [`jest.retryTimes(n, {entireDescribe: true})`](/docs/jest-object#jestretrytimesnumretries-options), and each block inside it, still runs all of its own `beforeAll` hooks after one of them fails, because an error in an `afterAll` hook would end the retries.

### `testTimeout` in a project config

Jest applies [`testTimeout`](/docs/configuration#testtimeout-number) from a project config. Jest 30 accepted the option there but used the root value, or 5000 ms.

If tests now time out, raise the project's `testTimeout` or remove it.

### `jest.setTimeout` inside tests and hooks

With `jest-circus`, [`jest.setTimeout()`](/docs/jest-object#jestsettimeouttimeout) now works while the tests run. In a test, `beforeEach` or `afterEach` it applies to the current test, and in `beforeAll` or `afterAll` to the rest of the file. Since Jest 27 these calls did nothing.

If tests now time out, look for a call with a low value, or with `Infinity`, which Node.js turns into 1 ms. Raise the value or remove the call.

### Test and hook functions in `handleTestEvent`

`jest-circus` releases the functions of a `describe` block's tests and hooks when the block finishes, so most of the variables they use can be garbage collected before the test file ends. A custom environment that reads `test.fn` or `hook.fn` in a later event, such as `run_finish`, gets `undefined`. Read it in an earlier event, such as `test_start` or `hook_start`. The types include `undefined` in every event, so TypeScript code needs a check there too.

### Functions in `testEnvironmentOptions`

Workers can't receive functions, so in Jest 30 a function in [`testEnvironmentOptions`](/docs/configuration#testenvironmentoptions-object) was missing from the options that the test environment got, or `null` if it was in an array, unless the tests ran in the main process. Jest now throws before it starts the workers. Move the function to a module, for example a custom [`testEnvironment`](/docs/configuration#testenvironment-string), or use `--runInBand`.

### `coverageMap` in custom reporters

With `--coverage`, Jest builds the coverage map before it calls any reporter's `onRunComplete`. A custom reporter can read `results.coverageMap` there, whatever its position in `reporters`. Since Jest 28 the map was `undefined` for reporters listed before the built-in coverage reporter, which was every custom reporter.

Coverage for untested files is collected in that step, so `onRunComplete` of every reporter now starts after it.

### Custom reporters are transformed

Jest now applies [`transform`](/docs/configuration#transform-objectstring-pathtotransformer--pathtotransformer-object) to custom [`reporters`](/docs/configuration#reporters-arraymodulename--modulename-options), as it does to `globalSetup`, `runner` and `testEnvironment`. Reporters in `node_modules` are not transformed by default. A reporter in a linked package, such as a workspace, can be transformed, because Jest normally uses its real path, which is outside `node_modules`.

A reporter that Node could load by itself can now fail, for example:

- a TypeScript reporter, if `babel-jest` has no TypeScript preset
- an ES module in a `.js` file that uses `import.meta` or top-level `await`, if your transformer turns it into CommonJS
- a reporter, or a file it loads with `require`, that matches a transformer with only `processAsync`

Line numbers in a reporter's stack traces can now be those of the transformed code.

To leave a reporter and the files it loads untransformed, add the reporter's resolved path to [`transformIgnorePatterns`](/docs/configuration#transformignorepatterns-arraystring). Keep `/node_modules/` in the list, because your value replaces the default.

### More files in `babel` coverage

With `coverageProvider: 'babel'`, coverage includes every file your config selects. Jest 30 left out these files:

- `babel-jest`: files outside the working directory. A monorepo package that a test loads from a sibling folder is one example.
- `@jest/transform`: files outside `rootDir`. It instruments files that have no transformer, or a transformer without `canInstrument`.
- Both packages: files below a `node_modules` folder, when `coveragePathIgnorePatterns` allows them.

Coverage percentages can change, so a [`coverageThreshold`](/docs/configuration#coveragethreshold-object) that passed before can fail. To leave files out, add their paths to [`coveragePathIgnorePatterns`](/docs/configuration#coveragepathignorepatterns-arraystring). Keep `/node_modules/` in that list unless you want coverage for dependencies.

### Type-only files in `v8` coverage

With `coverageProvider: 'v8'`, a file without executable code, such as one that only holds types, now has no statements in the coverage report. Jest 30 counted all its lines: as covered if a test loaded the file, and as uncovered if not.

Totals can go down in a project whose tests load such files, so a [`coverageThreshold`](/docs/configuration#coveragethreshold-object) that passed before can fail. The code itself is covered as before. Add tests, or lower the threshold.

### Code that `setupFiles` run in `v8` coverage

With `coverageProvider: 'v8'`, coverage now includes code that [`setupFiles`](/docs/configuration#setupfiles-array) run. Jest 30 started to collect coverage after the setup files, so it left out calls they made, and files that only they loaded.

Files that were missing can now add uncovered lines to the report, so a [`coverageThreshold`](/docs/configuration#coveragethreshold-object) that passed before can fail. Add tests, lower the threshold, or add the paths of files you don't want in the report to [`coveragePathIgnorePatterns`](/docs/configuration#coveragepathignorepatterns-arraystring).

### Runs that end too early

If the process ends while Jest still waits for a promise, for example from `globalTeardown` or a custom reporter, Jest now prints an error and exits with code 1. Jest 30 exited with code 0, even if a test had failed. Make sure that the promise settles.

### `process.exit()` in a test

A test that calls `process.exit(0)` or `process.exit()` when tests run in the main process, for example with `--runInBand` or with a single test file, now makes Jest exit with code 1. The call ends the whole run, so Jest 30 exited with code 0 even if other tests had failed or had not run yet. In a worker process it already failed the test file. Mock `process.exit` to test code that calls it.

### Errors in custom reporters

If a custom reporter throws in `onTestResult` while tests run in workers, Jest now prints the error and exits with code 1. Jest 30 dropped the error and did not run the remaining test files, and could still exit with code 0. Fix the error in the reporter.

### Coverage for Yarn Plug'n'Play virtual paths

With Yarn Plug'n'Play, a workspace that has peer dependencies is loaded from a virtual path when another workspace imports it. If tests also loaded it from its real path, Jest 30 reported the file more than once, each time with only part of the hits. Jest now adds up the hits under the real path, with both coverage providers.

Coverage percentages can change. The total can also go down, because a well-covered file no longer counts twice, so a [`coverageThreshold`](/docs/configuration#coveragethreshold-object) that passed before can fail. A threshold for a path below `.yarn/__virtual__` needs the real path instead.

### Unknown `jest.useFakeTimers` options

`jest.useFakeTimers()` now throws for an option that does not exist, and for a name in `doNotFake` that is not an API Jest can fake. Jest 30 ignored them. For example, `toFake`, which Sinon and Vitest have, faked every API. Use `doNotFake` to list the APIs to leave alone.

### More than one of `--changedSince`, `--lastCommit` and `--changedFilesWithAncestor`

These options each choose which changes to test, and passing more than one of them now fails. In Jest 30 all but one were ignored. For example, in a git repository `--changedSince=main --lastCommit` could skip tests that `--changedSince=main` runs. Keep the one you need.

### `--onlyChanged` without a repository

`--onlyChanged`, `--changedSince`, `--lastCommit` and `--changedFilesWithAncestor` now exit with code 1 if Jest finds no git, hg or sl repository. In Jest 30 they ran no tests and passed, for example in a container without the `.git` folder. Use `--passWithNoTests` to keep passing.

### Jest exits when open handles keep it running

When the `jest` command is still running 10 seconds after it warned that Jest did not exit, it now exits with the exit code of the test run. By default that is 11 seconds after the tests completed. Jest 30 waited forever. This mostly affects tests that run in the main process, for example a single test file or `--runInBand`, because Jest already stopped worker processes that did not exit.

Close servers, connections and timers in `afterAll` or `globalTeardown`. `--detectOpenHandles` shows where they were opened. If something needs more time after the run, such as a custom reporter that writes in the background, await it in `onRunComplete` or increase [`openHandlesTimeout`](/docs/configuration#openhandlestimeout-number). Set `openHandlesTimeout` to `0` to keep waiting as before. This also turns off the warning. The option must be a number from 0 to 2147483647, because Node would run a longer timer after 1 ms. Jest now rejects everything else, including `null` and strings such as `"5000"`.

Jest does not stop processes that your tests or `globalSetup` started. A dev server that kept Jest running before now keeps running after Jest exits, and holds on to its port. Stop it in `afterAll` or `globalTeardown`.

`--detectOpenHandles`, watch mode and scripts that call `run()` from `jest` or `jest-cli` behave as before.

## Matcher Changes

### `toMatchObject` compares regular expressions

`toMatchObject` and snapshot property matchers compare an expected regular expression by its source and flags. In Jest 30 it matched every value.

It does not test a string against the expression. Use `expect.stringMatching` for that:

```js
expect({message: 'hello'}).toMatchObject({
  message: expect.stringMatching(/hello/),
});
```

### `toMatchObject` compares `URL`, `Blob` and `File` objects

`toMatchObject` and snapshot property matchers compare an expected `URL` by `href`, a `Blob` by `size` and `type`, and a `File` also by `name`. In Jest 30 any two `URL` objects matched, and in the jsdom environment any two `Blob` or `File` objects.

If a test now fails, check that it expects the right URL or file. The content of a `Blob` or `File` is not compared.

### `toHaveProperty` compares properties of primitives

`toHaveProperty(keyPath, value)` compares the value when the last property belongs to a primitive. In Jest 30 `expect({name: 'Ada'}).toHaveProperty('name.length', 6)` passed, because the matcher only checked that `length` exists. The same applies to a `Proxy` that returns a value for a property that the `in` operator does not find.

If a test now fails, check that it expects the right value.

### `arrayContaining`, `arrayOf` and `objectContaining` compare iterables

`expect.arrayContaining`, `expect.arrayOf`, `expect.objectContaining` and their `expect.not` versions compare the contents of `Set`, `Map` and other iterable objects, as `toEqual` does. In Jest 30 two such objects of the same type matched whatever they contained.

If a test now fails, check that it expects the right contents. Two different generators or other iterators are compared by their values, which consumes them. Use `expect.any(Object)` for that property if the test reads the iterator afterwards. An iterator always equals itself, and comparing it with itself does not consume it.

### Binary data is compared by its bytes

Every matcher that compares values deeply - among them `toEqual`, `toStrictEqual`, `toMatchObject`, `toContainEqual`, `toHaveBeenCalledWith` and snapshot property matchers - compares an `ArrayBuffer`, a `SharedArrayBuffer` and a `DataView` by the bytes it holds. Jest 30 read those bytes in `toStrictEqual` alone, and never for a `SharedArrayBuffer`. Everywhere else any two of them were equal, because their bytes are in an internal slot and there was nothing else to compare:

```js
// Passed in Jest 30, fails in Jest 31
expect(Uint8Array.from([1, 2]).buffer).toEqual(Uint8Array.from([3, 4]).buffer);
```

For the same reason `toMatchObject` now compares a typed array by its elements instead of treating a shorter one as a subset of a longer one, as it already did for arrays:

```js
// Passed in Jest 30, fails in Jest 31
expect({body: Uint8Array.from([1, 2, 3])}).toMatchObject({
  body: Uint8Array.from([1, 2]),
});
```

It also no longer accepts a plain object where a typed array is expected.

A buffer whose bytes have been transferred away is equal to another detached buffer and to nothing else, since there are no bytes left to compare. Properties added to a buffer or a view are still compared, except by `toStrictEqual`, which ignores them on an `ArrayBuffer`, a typed array and a `DataView`.

### `arrayContaining` uses each received item only once

`expect.arrayContaining` (and `expect.not.arrayContaining`) now matches each expected item against a distinct received item. In Jest 30 one received item could satisfy several expected items, so this passed:

```js
expect(['foo bar']).toEqual(
  expect.arrayContaining([
    expect.stringContaining('foo'),
    expect.stringContaining('bar'),
  ]),
);
```

In Jest 31 it fails, because both matchers would have to use the single received item `'foo bar'`. The same applies to duplicate expected items, such as `expect.arrayContaining([expect.any(Number), expect.any(Number)])` against `[1]`.

If a test now fails, check that the received array really contains as many matching items as the expected array asks for, or relax the expected array.

### `.resolves` and `.rejects` failures have a `cause`

When a promise settles the wrong way with an error, the assertion error that `.resolves` or `.rejects` throws now has that error as its `cause`. The failure report prints the original stack trace.

This affects tests that check these assertion errors, such as tests of custom matchers. `toThrow(new Error(message))` no longer matches, because it also compares `cause`. Pass the message as a string instead. Snapshots from `toThrowErrorMatchingSnapshot` and `toThrowErrorMatchingInlineSnapshot` gain a `Cause:` line.

### `.rejects.toThrow` accepts rejections that are not errors

`.rejects.toThrow` checks any value that a promise rejects with, as `toThrow` does for thrown values. In Jest 30 a rejection that wasn't an `Error` counted as if nothing was thrown, so `.rejects.not.toThrow()` passed.

```js
// Passed in Jest 30, fails in Jest 31
await expect(Promise.reject('apple')).rejects.not.toThrow();
```

If a test now fails, check whether the promise should reject with that value.

### `Blob` and `File` objects are compared by their metadata

Matchers such as `toEqual` and `toHaveBeenCalledWith` compare `Blob` objects by `size` and `type`, and `File` objects also by `name`. In Jest 30 any two were equal in the jsdom environment, unless properties added to them differed.

If a test now fails, check that it expects the right file. The content is not compared.

### `ArrayBuffer` and `DataView` snapshots contain the bytes

`pretty-format` prints the bytes of every `ArrayBuffer` and `DataView`. Jest 30 printed some of them as `ArrayBuffer []` or `DataView []`, such as `Float32Array.of(1).buffer` in the node environment and the result of `crypto.subtle.digest()` from `node:crypto` in the jsdom environment.

`BigInt64Array`, `BigUint64Array`, `Float16Array` and `SharedArrayBuffer` are printed as lists of their items, like the other typed arrays and `ArrayBuffer`. Jest 30 printed them as objects with index keys, such as `BigInt64Array {"0": 1n}`, and with the `min` option without their type name.

If a snapshot now fails for this reason, check the bytes and run Jest with `-u` to update it.

### `expect.assertions` needs a number

`expect.assertions()` now throws if it is not called with a non-negative integer. In Jest 30, `expect.assertions()` and calls with a value that isn't a number, such as `undefined`, `null` or `'2'`, checked nothing.

If a test now fails, pass the number of assertions that it makes. If that number varies, use `expect.hasAssertions()` instead.

In Jest 30, `expect.assertions(undefined)` in a test also cancelled a count from a `beforeEach` hook. Call `expect.assertions` with the right number in that test instead, or move the call from the hook to the tests that need it.

## Snapshots and Output Changes

### Broken snapshot files

A test file now fails if its snapshot file cannot be read, for example because of a merge conflict. Without `--ci`, Jest 30 wrote the file again, so the tests passed without comparing anything, and the snapshots of skipped tests were lost.

Fix the file, or run Jest with `--updateSnapshot` to write it again.

### `FormData`, `Headers` and `URLSearchParams` snapshots contain the entries

Snapshots now show what these objects contain, and so do other web API classes that hold key-value pairs. Failure messages show it too, except when an assertion compares objects with such a value and another property also differs. The diff then lists the methods of the value and only marks the other property. With current versions of Node, Jest 30 printed them as empty, so a snapshot passed whatever they contained.

```diff
-URLSearchParams {}
+URLSearchParams {
+  "page" => "2",
+}
```

A file in a `FormData` prints with its `name`, `size` and `type`, but not its contents.

Run `jest -u` to update your snapshots. `Headers` can contain secrets such as `Authorization`, so check the new snapshots before you commit them.

### Boxed primitives in `pretty-format`

`Number`, `String`, `Boolean`, `BigInt` and `Symbol` objects are printed with the primitive they wrap. `new Number(1)` gives `[Number: 1]`, where Jest 30 gave `Number {}`. Properties added to such an object and the name of a subclass are no longer printed.

Run Jest with `-u` to update snapshots that contain these objects.

### Snapshot hints must be strings

`toMatchSnapshot` and `toThrowErrorMatchingSnapshot` throw when the hint is not a string. Jest 30 converted other values to a string, and ignored falsy values such as `null` and `0`.

To keep the name of a stored snapshot, pass `String(hint)`. If the hint was falsy, leave it out.

```js
expect(value).toMatchSnapshot({id: expect.any(Number)}, 'created user');
```

### Inline snapshots need Prettier 3

Jest formats a file with [Prettier](https://prettier.io/) after it writes inline snapshots to it. This needs Prettier 3 or later. With an older version, a test run that writes inline snapshots now fails. Update Prettier, or set [`prettierPath: null`](/docs/configuration#prettierpath-string--null) to write inline snapshots without it. Snapshots with several lines are then not indented.

The Jest 29 docs suggested to install Prettier 2 as `prettier-2` for projects that use Prettier 3, and to set `prettierPath` to it. Remove that option and the package.

If your Prettier config has no `tabWidth`, new inline snapshots are indented by 2 spaces inside the matcher call. Jest 30 indented them by 1. Existing snapshots still pass and keep their indentation until they are updated. The exception is a snapshot whose matcher call starts at the beginning of a line, outside of a test: it gets 2 more spaces the next time Jest writes a snapshot in that file.

## Module & Runtime Changes

### `.mts` is always ESM, `.cts` is always CommonJS

Jest decides the module format of `.mts` and `.cts` files on the extension alone, as Node does. In Jest 30 both were CommonJS unless listed in `extensionsToTreatAsEsm`.

- A `.mts` file loads as an ECMAScript Module if you run Node with `--experimental-vm-modules`, so a transformer has to emit ESM for it. Without the flag, it still runs as CommonJS. `.mts` in `extensionsToTreatAsEsm` is still accepted.
- CommonJS variables such as `__dirname` and `require` are not defined in an ES module, and neither is the `jest` global. Use `import.meta.dirname`, and import `jest` from `@jest/globals`. `jest.mock()` does not mock ES modules, so use [`jest.unstable_mockModule()`](ECMAScriptModules.md#module-mocking-in-esm) for those.
- A `.cts` file loads as CommonJS. `.cts` in `extensionsToTreatAsEsm` is a configuration error.

### jsdom 31

`jest-environment-jsdom` uses jsdom 31, where Jest 30 used jsdom 26. See the [jsdom releases](https://github.com/jsdom/jsdom/releases) for what changed in jsdom. You may also need to change your setup:

- The optional canvas backend is `@napi-rs/canvas`. Install it instead of `canvas`.
- Jest no longer empties `document.body` when a test file ends, so custom elements get no `disconnectedCallback` at that point. If your tests depend on that cleanup, call `document.body.replaceChildren()` in an `afterEach` or `afterAll` hook.
- jsdom now has `PointerEvent`, so libraries that check for it take another code path than before. If a click no longer opens a menu or presses a button, update `@testing-library/user-event` and the component library first. For example, React Aria can take the pointer events of older versions of `@testing-library/user-event` for those of a screen reader.
- `window.innerWidth`, `window.innerHeight` and similar properties are now getters, so `jest.replaceProperty(window, 'innerWidth', 500)` throws. Use `jest.spyOn(window, 'innerWidth', 'get').mockReturnValue(500)` instead. A plain assignment (`window.innerWidth = 500`) still works, but turns the property back into a normal value, so `jest.spyOn` with `'get'` throws after it. Use only one of the two in a test file.
- `getComputedStyle()` returns `inline` as the `display` of elements such as `<strong>`, where it used to return an empty string. Testing Library therefore no longer puts spaces around their text in accessible names: `<button>Continue to<strong>Acme</strong></button>` is now named "Continue toAcme", as in a browser. Add the missing space to the markup, or change the name that the test expects if it is correct without one.
- The undocumented `window._globalProxy` is gone. Packages that use it to replace `window.location`, such as `jest-location-mock`, no longer work. To set the URL of a test file, use the [`url` option](/docs/configuration#testenvironmentoptions-object), and to change it during a test, `history.pushState()`. jsdom doesn't let you mock `location.assign()`, `replace()` and `reload()`, so call them from a module of your own and mock that module.
- The types of jsdom no longer compile with the TypeScript option `moduleResolution: 'node10'` (or `'node'`), which is also the default for `module: 'commonjs'`. Use `'bundler'`, `'node16'` or `'nodenext'`, or set `skipLibCheck: true`.

To keep an older jsdom version, [build your own environment](/docs/test-environment) with `@jest/environment-jsdom-abstract`.

### JSON imports need an import attribute

Under native ESM, importing JSON without an import attribute throws `ERR_IMPORT_ATTRIBUTE_MISSING`, as it does in Node. Jest 30 printed a warning.

```js
import config from './config.json' with {type: 'json'};

const {default: data} = await import('./data.json', {with: {type: 'json'}});
```

### `jest.mock` in a conditional statement

With `babel-jest`, a call that Jest hoists, such as [`jest.mock()`](/docs/jest-object#jestmockmodulename-factory-options), inside an `if`, a loop or a `switch` now moves to the top of its block together with that statement. It does not matter if the statement has braces:

```js
import banana from './banana';

// Runs before `./banana` is loaded, with and without the braces.
if (process.env.MOCK_BANANA) {
  jest.mock('./banana');
}
```

Jest 30 moved the statement only when it had no braces. With braces the call stayed below the imports, so the file's own import got the real module.

Jest now throws when the statement uses a variable that the same block declares, or a value that the code above it sets. This includes an imported value, since imports are loaded below a hoisted statement:

```js
const isCI = Boolean(process.env.CI);

// Error: it uses `isCI`, which is declared in the same block.
if (isCI) {
  jest.mock('./banana');
}
```

A constant in the module name of the call is the exception. When its value has no side effects, as in `const name = './banana'`, it is hoisted with the statement.

Put the condition in the statement itself. For a value from another module, call `require` there:

```js
if (process.env.CI) {
  jest.mock('./banana');
}

if (require('./config').mockBanana) {
  jest.mock('./banana');
}
```

Jest sees a value that the code above the statement sets directly, such as `process.env.MOCK_BANANA = '1'`, or with `Object.assign`. It does not see a value that another function call or an import sets. With `import 'dotenv/config'`, the statement runs before that module is loaded, and there is no error.

A loop moves as a whole only when Babel keeps it a loop. With `@babel/preset-env` and targets that have no block scoping, Babel moves the body of a loop into a function when a mock factory uses the loop variable. The call then stays in place, below the imports, and there is no error, unless its module name uses the loop variable.

A statement that holds other code than hoisted calls, such as a `console.log`, a variable or a `try`, stays in place as in Jest 30. The call moves to the top of its own block:

```js
if (process.env.CI) {
  console.log('Mocking banana');
  // Runs before the `console.log`, but below the imports of the file.
  jest.mock('./banana');
}
```

Jest throws when the module name of the call uses a variable of that block, since the call moves above the variable. A constant with a value that has no side effects moves with the call. A factory can use one, because it runs later. Jest also throws when the call has no other code in its own block, since it would not move above anything. A `case` of a `switch` is not a block, so a call in a `case` next to other code throws too:

```js
// Error: it holds other code than hoisted calls.
if (process.env.CI) jest.mock('./banana');
else console.log('Using the real banana');
```

If the call must stay where it is, use [`jest.doMock()`](/docs/jest-object#jestdomockmodulename-factory-options) or [`jest.dontMock()`](/docs/jest-object#jestdontmockmodulename), which are not hoisted. They only affect modules that are loaded after the call. A module that the file imports at the top is already loaded, so load it with `require` or `import()` after the call.

### Custom resolvers are not called for Jest's own modules

Jest no longer calls a custom [`resolver`](/docs/configuration#resolver-string) for the modules that its own packages load inside the test environment, such as the dependencies of `jest-circus` and `expect`. It finds them with the default resolver.

The resolver still handles everything your tests and source files load, including `expect` when a test file requires it. If your resolver replaced one of Jest's own dependencies, that replacement no longer applies.

### Files are found with the Node `fs` APIs

Without Watchman, Jest finds files with the Node `fs` APIs, also when the config sets [`haste`](/docs/configuration#haste-object). In Jest 30, a config with `haste` but without `forceNodeFilesystemAPI` used the system `find` on Linux and macOS.

File extensions are then matched case-sensitively. Jest no longer finds files such as `Example.JS` for mocks, for coverage of untested files, or as tests when your `testMatch` or `testRegex` matches them. Rename the files, or add `JS` to [`moduleFileExtensions`](/docs/configuration#modulefileextensions-arraystring).

### `modulePathIgnorePatterns` are matched against files only

Without Watchman, Jest matches [`modulePathIgnorePatterns`](/docs/configuration#modulepathignorepatterns-arraystring) against the path of each file, as it already did with Watchman and with the system `find`. In watch mode, the same holds for [`watchPathIgnorePatterns`](/docs/configuration#watchpathignorepatterns-arraystring). In Jest 30, the Node `fs` crawler also matched them against the path of each directory, and skipped a directory that matched with everything in it.

A pattern that matches a directory and not the files in it no longer ignores those files. With `/dist$`, Jest 30 skipped `dist` unless it used Watchman or the system `find`, and Jest 31 finds `dist/index.test.js` and can run it as a test. Use a pattern that also matches the files, such as `/dist/`.

A pattern that accepts some files in a directory that it rejects now works without Watchman too: with `<rootDir>/packages/(?!keep/)`, Jest finds the files in `packages/keep`.

### CommonJS dependencies run first in an ESM graph with top-level `await`

On Node 24.9 and later, Jest links a native ESM graph with top-level `await` completely before it runs the ES modules. The CommonJS dependencies run before all the ES modules, as they already do in a graph without top-level `await`. A test file that uses `await import()` at the top level is such a graph.

In Jest 30, an ES module could run before a CommonJS module that a later `import` loads. If the CommonJS module needs that setup, move the setup to [`setupFiles`](/docs/configuration#setupfiles-array), or import the CommonJS module dynamically:

```js
import './set-env.mjs';

const {default: config} = await import('./config.cjs');
```

### A CommonJS module that throws on `import` runs once

When native ESM imports a CommonJS module that throws, Jest keeps the error and later imports of the module throw it again, as in Node. Jest 30 ran the module again on every import.

If a test changes the environment or registers a mock and then imports the module again, call `jest.resetModules()` first:

```js
process.env.PORT = 'invalid';
await expect(import('./config.cjs')).rejects.toThrow('Invalid port');

jest.resetModules();
process.env.PORT = '8080';
await import('./config.cjs');
```

### Failed ESM imports have the error codes of Node

An `import` that fails for one of these reasons has the error code that Node gives it. In Jest 30 the code was `MODULE_NOT_FOUND`, which is still the code of a failed `require()`.

| Import                                    | Code                             |
| ----------------------------------------- | -------------------------------- |
| Missing file or package                   | `ERR_MODULE_NOT_FOUND`           |
| Unknown `node:` specifier                 | `ERR_UNKNOWN_BUILTIN_MODULE`     |
| URL scheme other than `file:` and `data:` | `ERR_UNSUPPORTED_ESM_URL_SCHEME` |

Update code that checks `error.code` after a failed `import()`.

### Relative and absolute ESM imports are percent-decoded

Under native ESM, Jest decodes percent-encoding in a relative or absolute specifier, as Node does. `import './a%20b.mjs'` loads the file `a b.mjs`. The same applies to `jest.unstable_mockModule`.

- To import a file with a literal `%` in its name, write `%25`: `./100%25.mjs` loads `100%.mjs`.
- To import an absolute path that can contain `%`, such as one built from `import.meta.dirname`, convert it with `pathToFileURL(file).href`.
- A `moduleNameMapper` pattern now matches the decoded specifier.

### `mockReset` returns to the initial implementation

[`mockFn.mockReset()`](/docs/mock-function-api#mockfnmockreset), [`jest.resetAllMocks()`](/docs/jest-object#jestresetallmocks) and [`resetMocks`](/docs/configuration#resetmocks-boolean) now return a mock to the function passed to `jest.fn()`, or to the original method of a spy. In Jest 30 the mock returned `undefined` after a reset, including spies that were never changed.

```js
const mockFn = jest.fn(() => 'initial');
mockFn.mockReturnValue('changed');

mockFn.mockReset();
mockFn(); // 'initial', and undefined in Jest 30
```

You can remove code that passes the same implementation to a `jest.fn(implementation)` mock again after a reset. Keep it for mocks that get their implementation later, as in `jest.fn().mockReturnValue('value')` or `jest.fn().mockImplementation(implementation)`, because those still return `undefined` after a reset. If a test needs a mock that returns `undefined`, call `mockFn.mockReset().mockReturnValue(undefined)`. Do the same for a spy whose original method must not run.

With `resetMocks`, check spies that a file changes only once, at the top level or in `beforeAll`. The reset before each test removes that change, so from now on **the original method runs**, for example one that sends a request. Change the spy in `beforeEach`, which runs after the reset:

```js
const send = jest.spyOn(client, 'send');

beforeEach(() => {
  send.mockReturnValue(undefined);
});
```

[`mockFn.mockRestore()`](/docs/mock-function-api#mockfnmockrestore) resets the mock in the same way. After it, a `jest.fn(implementation)` mock calls `implementation`, and a variable that still holds the spy calls the original method. Both returned `undefined` in Jest 30.

### Mocks of paths that `moduleNameMapper` sends to one file

When a [`moduleNameMapper`](/docs/configuration#modulenamemapper-objectstring-string--arraystring) entry without backreferences maps several relative or absolute paths to one file, a mock of one path applies only to that path. In Jest 30 it applied to everything mapped to the file, and the last mock replaced the others.

```js
// moduleNameMapper: {'\\.png$': '<rootDir>/fileMock.js'}
jest.mock('./one.png', () => 'one');

require('./one.png'); // 'one'
require('./two.png'); // the content of `fileMock.js`, was 'one' in Jest 30
```

If a mock no longer applies, use the same name in `jest.mock` as the code under test:

- A mock of `./one.png` does not apply to an alias such as `@/one.png`. Jest prints a warning if both names have the same file name and are mapped to the same file.
- `./config` and `./config.js` have separate mocks, unless they are the mapped file.
- To remove a mock of `./one.png`, unmock that path. Unmocking `@/one.png` or the mapped file no longer removes it.

To mock everything that is mapped to the file, mock the file itself, here `fileMock.js`.

### `require()` in jsdom resolves the `browser` export condition

`require()` used to add the `node` export condition in every environment. A package that lists `node` before `browser` in its `exports` therefore loaded its Node build under `jest-environment-jsdom`, and `testEnvironmentOptions.customExportConditions` could not change that. Jest now adds `node` only when the test environment doesn't declare export conditions of its own. By default, `jest-environment-node` still provides `node`, and jsdom provides `browser`. If you set `customExportConditions` without `node`, `require()` no longer uses `node` in either environment.

If a dependency ships different builds for the two conditions, `require()` in a jsdom test can now load its browser build. To use `node` for `require()` again, add it to the environment options. It then also applies to `import`, which did not use it before:

```js
module.exports = {
  testEnvironmentOptions: {
    customExportConditions: ['browser', 'node'],
  },
};
```

## Package API Changes

- `buildSnapshotResolver` from `jest-snapshot` no longer accepts a custom loader. Replace `buildSnapshotResolver(config, localRequire)` with `buildSnapshotResolver(config)`. Jest now loads the resolver outside the test sandbox, so `jest.mock()` and `moduleNameMapper` no longer apply to its imports.
- `SourceMapSupport#getCallsite` returns a plain object with `functionName`, `scriptName`, `lineNumber` and `columnNumber`, like [`util.getCallSites()`](https://nodejs.org/api/util.html#utilgetcallsitesframecount-options). Replace `getFileName()`, `getLineNumber()` and `getColumnNumber()` with `scriptName`, `lineNumber` and `columnNumber`.
- `@jest/source-map` no longer exports `getCallsite`. Use `SourceMapSupport#getCallsite`. A mapped position reports a 1-indexed column.
- `SnapshotState#clear` from `jest-snapshot` needs the `testIdentity` that was passed to `match`, and only discards the snapshots of that test. Custom test runners that call it without an argument now get an error.
- `replaceMatchedToAsymmetricMatcher` from `jest-matcher-utils`, also available as `this.utils.replaceMatchedToAsymmetricMatcher` in custom matchers, no longer accepts the `expectedCycles` and `receivedCycles` arrays. Replace `replaceMatchedToAsymmetricMatcher(expected, received, [], [])` with `replaceMatchedToAsymmetricMatcher(expected, received)`. The result is the same, but TypeScript code that still passes the arrays no longer compiles.
- Type definitions no longer expose internal types that have been importable since Jest 30.4, such as `MockFunctionState` from `jest-mock` and `FormattedTestResult` from `@jest/test-result`.
- `Circus.DescribeBlock` no longer has `tests`. Read `children` and keep the entries whose `type` is `'test'`.
- `GlobalConfig.workerThreads` is required.
- `scheduleTests` of `createTestScheduler` from `@jest/core` no longer runs `globalTeardown` or exits the process when `bail` stops the run. It returns the results with `wasInterrupted: true`, or rejects if the `onRunComplete` of a reporter throws. Set the exit code yourself if your script relied on the exit. `runCLI` still runs `globalTeardown` and exits, but it rejects after `globalTeardown` if the `onRunComplete` of a reporter throws.
- Outside watch mode, the callbacks that `runTests` of a custom runner gets reject after `bail` has stopped the run. Before, the callbacks for the start and the result of a test file never settled. They still don't for a runner with `supportsEventEmitters`. Await each callback, or handle its rejection: `onResult(test, result).then(next)` without `await` or `catch` ends the process with an unhandled rejection. Stop when a callback rejects: a runner that ignores the errors and never calls `onStart` can run more files after the bail.
- `IHasteMap` from `jest-haste-map` requires `end()`. This affects custom haste maps passed through `haste.hasteMapModulePath`. Add a method that stops the watchers and returns a promise, or `async end() {}` if there are none. A class that extends the one from `jest-haste-map` inherits it.
