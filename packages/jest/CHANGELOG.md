## 31.0.0-next.0

### Features

- `[@jest/console, @jest/core, @jest/test-result, jest-matcher-utils, jest-mock, jest-validate]` [**BREAKING**] Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports ([#16604](https://github.com/jestjs/jest/pull/16604))
- `[@jest/core, @jest/reporters]` [**BREAKING**] Make the completed `coverageMap` available before calling reporters' `onRunComplete`, without changing reporter output order ([#16431](https://github.com/jestjs/jest/pull/16431))
- `[@jest/core, @jest/test-result, jest-runner]` Pass the `context` of the project that the test file belongs to when calling `onTestCaseStart` and `onTestCaseResult` of a reporter. If several projects shared a runner, every test case got the context of the same project. This also fixes the live test count of the default reporter, which counted the tests of finished files in the other projects twice. The `test-case-start` and `test-case-result` events of a runner can have the `Test` as an optional third element, and `jest-runner` adds it. If a custom runner leaves it out, the test cases of a file that is in two projects with that runner get the context of one of them ([#17034](https://github.com/jestjs/jest/pull/17034))
- `[@jest/core, @jest/types]` Add the `cause` and `errors` of an error that a test file throws while loading to `testExecError` ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[@jest/core, jest-changed-files]` Resolve the VCS roots once per set of roots and reuse them across `--onlyChanged` runs, instead of shelling out to `git`, `hg` and `sl` on every run ([#16434](https://github.com/jestjs/jest/pull/16434))
- `[@jest/core, jest-runtime]` Index the files once for projects that share a root directory and file settings, instead of once per project. The new `Runtime.getHasteMapId` returns the same id for projects that can share a haste map. A cache directory inside `rootDir` hides only its own files, not those of another directory whose path contains or starts with the same text. ([#16820](https://github.com/jestjs/jest/pull/16820))
- `[@jest/core, jest-util, jest-watcher]` Write the escape sequences of watch mode without `ansi-escapes` ([#16879](https://github.com/jestjs/jest/pull/16879))
- `[@jest/core, jest, jest-cli]` Run every `globalTeardown`, even if another one or a reporter throws. Jest prints an error before the next teardown runs, and a teardown that calls `process.exit(0)` no longer hides it. The new `isPrintedError(error)` tells callers of `runCLI` whether Jest already printed the error it rejected with ([#16871](https://github.com/jestjs/jest/pull/16871))
- `[@jest/core]` [**BREAKING**] Apply `transform` to custom `reporters` ([#17039](https://github.com/jestjs/jest/pull/17039))
- `[@jest/core]` [**BREAKING**] Fail `--onlyChanged` and related flags outside a repository, unless `--passWithNoTests` is set ([#16838](https://github.com/jestjs/jest/pull/16838))
- `[@jest/core]` [**BREAKING**] Return the results from `scheduleTests` of `createTestScheduler` when `bail` stops the run, with `wasInterrupted: true`, or reject if the `onRunComplete` of a reporter throws. It no longer runs `globalTeardown` or exits the process, so a caller that needs either has to do it. `runCLI` and `jest` still do both. If the `onRunComplete` of a reporter throws after a bail, `runCLI` rejects after `globalTeardown`, and `jest` exits with code 1 instead of `testFailureExitCode`. Outside watch mode, the start, result and failure callbacks of a custom runner without `supportsEventEmitters` now reject once a run has bailed ([#17023](https://github.com/jestjs/jest/pull/17023))
- `[@jest/core]` [**BREAKING**] Throw if `--selectProjects` has a name that no project has ([#16830](https://github.com/jestjs/jest/pull/16830))
- `[@jest/environment-jsdom-abstract]` Add `@napi-rs/canvas` as an optional peer dependency, which jsdom 31 and newer use instead of `canvas` ([#16745](https://github.com/jestjs/jest/pull/16745))
- `[@jest/environment, @jest/schemas, @jest/types, jest-config, jest-runtime]` [**BREAKING**] Remove the `sandboxInjectedGlobals` option. `jest-environment-node` and `jest-environment-jsdom` run tests with an ordinary global object, where reading a global is as fast as reading an injected one ([#17026](https://github.com/jestjs/jest/pull/17026))
- `[@jest/expect-utils]` [**BREAKING**] Compare `Blob` objects by size and type, and `File` objects also by name, so that different files are no longer equal in the jsdom environment, and a file no longer equals a mock that only inherits its prototype ([#16670](https://github.com/jestjs/jest/pull/16670))
- `[@jest/expect-utils]` [**BREAKING**] Compare `URL`, `Blob` and `File` objects by their properties in `toMatchObject` and in snapshot property matchers, so that different URLs and files no longer match ([#16701](https://github.com/jestjs/jest/pull/16701))
- `[@jest/expect-utils]` [**BREAKING**] Compare an `ArrayBuffer`, a `SharedArrayBuffer` and a `DataView` by their bytes, and leave binary data to that comparison in `subsetEquality`, so `expect(bufferA).toEqual(bufferB)` and `toMatchObject` no longer pass for different bytes. Properties added to a buffer or a view are compared as before, a detached buffer is compared without reading its bytes, and binary data that matches is not reported as a difference. A value that only carries a binary tag, and a view that no longer fits its buffer, are compared by their keys instead. ([#16731](https://github.com/jestjs/jest/pull/16731))
- `[@jest/expect-utils]` [**BREAKING**] Compare regular expressions by source and flags in `subsetEquality`, so `expect({a: /foo/}).toMatchObject({a: /bar/})` no longer passes ([#16563](https://github.com/jestjs/jest/pull/16563))
- `[@jest/expect-utils]` Support using [`Error.isError`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/isError) to handle cross-realm error objects ([#16608](https://github.com/jestjs/jest/pull/16608))
- `[@jest/fake-timers, jest-runtime]` [**BREAKING**] Throw for unknown `jest.useFakeTimers` options and unknown `doNotFake` names ([#16840](https://github.com/jestjs/jest/pull/16840))
- `[@jest/reporters, @jest/test-result, @jest/types, jest-circus]` List the tests and `beforeAll` hooks that passed on a retry in the summary, and add `failedAttempts` and `retriedSetups` to test results ([#16986](https://github.com/jestjs/jest/pull/16986))
- `[@jest/reporters]` [**BREAKING**] Merge coverage for Yarn Plug'n'Play virtual paths into the corresponding real files so that peer-dependent workspaces appear once in Babel and V8 coverage reports. Coverage percentages can change, so a `coverageThreshold` that passed before can fail. ([#16952](https://github.com/jestjs/jest/pull/16952))
- `[@jest/reporters]` [**BREAKING**] Report files without executable code, such as type-only files, with no statements in V8 coverage, instead of as uncovered when no test loads them and as fully covered when one does ([#16699](https://github.com/jestjs/jest/pull/16699))
- `[@jest/reporters]` Add `unstable_getRawCoverage` and `unstable_addRawCoverage` to `CoverageReporter`. They give out the coverage of a run before it is converted, and add it to another reporter, so that the coverage of several runs can be merged. The format can change in any release ([#17025](https://github.com/jestjs/jest/pull/17025))
- `[@jest/snapshot-utils, jest-runtime, jest-snapshot]` Move the `EXTENSION` constant into `@jest/snapshot-utils`, so `jest-runtime` no longer depends on `jest-snapshot` ([#16453](https://github.com/jestjs/jest/pull/16453))
- `[@jest/snapshot-utils, jest-snapshot]` [**BREAKING**] Fail tests whose snapshot file cannot be read, instead of writing the file again ([#16845](https://github.com/jestjs/jest/pull/16845))
- `[@jest/source-map, jest-jasmine2]` [**BREAKING**] `SourceMapSupport#getCallsite` reports a 1-indexed column for a mapped position, so `--testLocationInResults` columns are 1-indexed with `jest-jasmine2` too ([#16632](https://github.com/jestjs/jest/pull/16632))
- `[@jest/source-map]` [**BREAKING**] `SourceMapSupport#getCallsite` returns a plain object, like `util.getCallSites()`, instead of a V8 `CallSite` ([#16632](https://github.com/jestjs/jest/pull/16632))
- `[@jest/source-map]` [**BREAKING**] Remove the deprecated `getCallsite` export; use `SourceMapSupport#getCallsite` ([#16632](https://github.com/jestjs/jest/pull/16632))
- `[@jest/test-result, jest-runner]` Add three optional hooks for runners: `options` on `Test` for one file, `runOptions` on `TestRunnerContext` for one run, and `operations` on a runner for what it can do besides `runTests`. `jest-runner` supports `testNamePattern` in the `options` of a test, which replaces the global pattern for that file ([#17071](https://github.com/jestjs/jest/pull/17071))
- `[@jest/test-result]` Add the `memoryUsage` of each test file to the `--json` output when `--logHeapUsage` is on ([#17091](https://github.com/jestjs/jest/pull/17091))
- `[@jest/test-result]` Export `packValue` and `unpackValue`, which convert values such as errors, `Map` and `Date` to JSON and back, `copyAsUnpacked`, which copies a value the same way, and `copyTestResult` and `copyAssertionResult`, which copy results. The type `PackedValue` is exported too ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[@jest/transform, babel-jest]` [**BREAKING**] Instrument every file Jest selects for coverage: `babel-plugin-istanbul` skipped the files outside the working directory, which lost coverage when Jest ran from a subfolder, the files outside `rootDir` when Jest itself instrumented them, and the files below a `node_modules` folder ([#16724](https://github.com/jestjs/jest/pull/16724))
- `[@jest/transform, jest-resolve, jest-util]` Honor `--preserve-symlinks` and `NODE_PRESERVE_SYMLINKS` in the path given to transformers, and in `module.paths` and `require.resolve.paths`. Also recognize `--preserve_symlinks`, a quoted flag in `NODE_OPTIONS` and `--no-preserve-symlinks`. `jest-util` exports the check as `shouldPreserveSymlinks` ([#16950](https://github.com/jestjs/jest/pull/16950))
- `[@jest/types, jest-circus]` [**BREAKING**] Release test and hook functions when their `describe` block finishes, so most of the variables they use no longer stay in memory until the test file ends ([#17012](https://github.com/jestjs/jest/pull/17012))
- `[@jest/types, jest-circus]` [**BREAKING**] Remove `Circus.DescribeBlock.tests`; read `children` instead ([#16635](https://github.com/jestjs/jest/pull/16635))
- `[@jest/types, jest-circus]` [**BREAKING**] Run `beforeEach` and `afterEach` hooks for `test.concurrent` tests, which skipped them without a warning. The `seenDone` property is removed from `Circus.Hook` and `Circus.TestEntry` ([#16785](https://github.com/jestjs/jest/pull/16785))
- `[@jest/types]` [**BREAKING**] `GlobalConfig.workerThreads` is required ([#16635](https://github.com/jestjs/jest/pull/16635))
- `[*]` [**BREAKING**] Drop support for `typescript@5.4`, `5.5` and `5.6`, minimum version is now `5.7` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[*]` [**BREAKING**] Drop support for Node.js versions 18, 20 and 25. The supported range is `^22.22.2 || ^24.15.0 || >=26.0.0` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[babel-plugin-jest-hoist]` [**BREAKING**] A hoisted call such as `jest.mock` in a conditional statement now behaves the same with and without a block. This covers `if` with its `else` branches, loops and `switch`, for example `if (process.env.CI) jest.mock('a')`. The whole statement moves to the top of its block. When the statement cannot move, the plugin throws an error that names `jest.doMock`. That is when it uses a variable that the same block declares, or a value that the code above it sets. A statement that holds other code than hoisted calls stays in place, and a call in it moves to the top of its own block. The plugin throws when that block holds nothing else, as in `if (process.env.CI) jest.mock('a'); else setup();`, when the call is in a `case` of a `switch` next to other code, and when the call uses a variable of that block outside its factory. Before, the result depended on the braces, and a statement without a block could throw at run time or crash the plugin ([#16587](https://github.com/jestjs/jest/pull/16587))
- `[create-jest, jest, jest-config]` [**BREAKING**] Load TypeScript configs with Node.js, and remove the built-in support for `ts-node` and `esbuild-register`. `@jest-config-loader` can now name any package or file that exports a function that returns the config, and the `ConfigLoader` type describes that function. `create-jest` writes `jest.config.mts` in packages with `"type": "commonjs"` ([#16854](https://github.com/jestjs/jest/pull/16854))
- `[expect, jest-circus]` [**BREAKING**] Isolate `expect.assertions` / `expect.hasAssertions` state per concurrent test so `test.concurrent` no longer shares assertion counts ([#16340](https://github.com/jestjs/jest/pull/16340))
- `[expect]` [**BREAKING**] Accept any rejected value in `.rejects.toThrow()`, as `toThrow()` does for thrown values. `.rejects.not.toThrow()` now fails when the rejection isn't an `Error` ([#16163](https://github.com/jestjs/jest/pull/16163))
- `[expect]` [**BREAKING**] Attach the rejection reason to the error `.resolves` throws for a rejected promise, and the fulfilled value to the error `.rejects` throws for a fulfilled promise, as its `cause` when the value is an error, so the failure report prints its stack trace ([#16484](https://github.com/jestjs/jest/pull/16484))
- `[expect]` [**BREAKING**] Compare the expected value in `toHaveProperty` when the last property belongs to a primitive. For example, `expect({name: 'Ada'}).toHaveProperty('name.length', 6)` now fails because the length is 3 ([#16729](https://github.com/jestjs/jest/pull/16729))
- `[expect]` [**BREAKING**] Include `iterableEquality` in `ArrayContaining`, `ArrayOf`, and `ObjectContaining` so that `Set`, `Map`, and other iterables inside these matchers are compared by content, not by reference ([#16512](https://github.com/jestjs/jest/pull/16512))
- `[expect]` [**BREAKING**] Throw if `expect.assertions` is not called with a non-negative integer ([#16841](https://github.com/jestjs/jest/pull/16841))
- `[jest-circus, jest-jasmine2, jest-snapshot]` [**BREAKING**] Support ES modules in `snapshotResolver` and remove the second argument to `buildSnapshotResolver`. Jest now loads the resolver outside the test sandbox, so `jest.mock()` and `moduleNameMapper` no longer apply to its imports. ([#16402](https://github.com/jestjs/jest/pull/16402))
- `[jest-circus, jest-jasmine2]` [**BREAKING**] Apply `testTimeout` set in a project config, which was accepted but ignored in favour of the root config's value ([#16513](https://github.com/jestjs/jest/pull/16513))
- `[jest-circus, jest-runtime]` [**BREAKING**] Apply `jest.setTimeout()` when it is called inside a test or hook. In a test, `beforeEach` or `afterEach` it applies to that test only, in `beforeAll` and `afterAll` to the rest of the file ([#16761](https://github.com/jestjs/jest/pull/16761))
- `[jest-circus]` [**BREAKING**] Give `beforeAll` and `afterAll` hooks their own count for `expect.assertions` and `expect.hasAssertions`, instead of counting their assertions for the next test ([#16850](https://github.com/jestjs/jest/pull/16850))
- `[jest-circus]` [**BREAKING**] Once a `beforeAll` hook fails, stop running the `beforeAll` hooks after it, the `beforeAll` and `afterAll` hooks of nested blocks, and the `afterEach` hooks of the tests it applies to. Blocks that retry with `jest.retryTimes(n, {entireDescribe: true})`, and the blocks inside them, still run all of their own `beforeAll` hooks ([#16899](https://github.com/jestjs/jest/pull/16899))
- `[jest-cli, jest-config]` [**BREAKING**] Exit the `jest` command if the process is still running 10 seconds after the warning about open handles, instead of waiting forever. An `openHandlesTimeout` that Node can't use for a timer is now an error ([#17085](https://github.com/jestjs/jest/pull/17085))
- `[jest-cli, jest-config]` [**BREAKING**] Reject command-line options with invalid JSON, and number options that are not a number ([#16837](https://github.com/jestjs/jest/pull/16837))
- `[jest-cli]` [**BREAKING**] Read the number in `--bail=<n>` and `--bail <n>` ([#16852](https://github.com/jestjs/jest/pull/16852))
- `[jest-cli]` [**BREAKING**] Reject more than one of `--changedSince`, `--lastCommit` and `--changedFilesWithAncestor` instead of ignoring all but one ([#16892](https://github.com/jestjs/jest/pull/16892))
- `[jest-cli]` [**BREAKING**] Reject values of boolean options other than `true` and `false`, such as `--ci=1`, and properties of boolean options, such as `--coverage.enabled=false` ([#16851](https://github.com/jestjs/jest/pull/16851))
- `[jest-config, jest-resolve, jest-runtime]` [**BREAKING**] Load `.mts` files as ECMAScript Modules and `.cts` files as CommonJS on the extension alone, and reject `.cts` in `extensionsToTreatAsEsm` ([#16636](https://github.com/jestjs/jest/pull/16636))
- `[jest-config]` [**BREAKING**] Check the types of the options that a preset sets, and reject a preset that exports a function or an array ([#16901](https://github.com/jestjs/jest/pull/16901))
- `[jest-config]` [**BREAKING**] Fail if a test path pattern is not a valid regular expression, instead of running all tests ([#16844](https://github.com/jestjs/jest/pull/16844))
- `[jest-config]` [**BREAKING**] Fail when a `"jest"` key in `package.json` points to a directory that is a symbolic link, as for any other directory. Jest loaded the `main` file of the package in it. The path has to name a config file ([#17100](https://github.com/jestjs/jest/pull/17100))
- `[jest-config]` [**BREAKING**] Read `ci` from the config file, keep the default (or the preset's value) for an option that is set to `undefined`, and keep the defaults of the `haste` options that a partial `haste` object does not set ([#16710](https://github.com/jestjs/jest/pull/16710))
- `[jest-config]` [**BREAKING**] Reject `coverageThreshold` values that cannot be checked, such as unknown metrics and strings ([#16836](https://github.com/jestjs/jest/pull/16836))
- `[jest-config]` [**BREAKING**] Reject a `coverageProvider` other than `babel` and `v8` ([#16868](https://github.com/jestjs/jest/pull/16868))
- `[jest-config]` [**BREAKING**] Reject invalid values of `shard`, `testFailureExitCode` and `workerIdleMemoryLimit`, such as `2//2`, `256` and `150%` ([#16847](https://github.com/jestjs/jest/pull/16847))
- `[jest-config]` [**BREAKING**] Throw for a `maxWorkers` value that is not a whole number or a percentage up to 100%, such as `2foo` or `125%` ([#16832](https://github.com/jestjs/jest/pull/16832))
- `[jest-config]` Accept directories that are symbolic links in `projects`. Jest left them out without a message, or failed with "No configuration found for any project" when there was no other project. A glob in `projects` now also matches such directories. If it matches a link and its target, the tests there run twice ([#17100](https://github.com/jestjs/jest/pull/17100))
- `[jest-diff]` Add an `isCommonLine` option to `diffLinesUnified2` and `diff`, to print lines that compare as equal as changed ([#17001](https://github.com/jestjs/jest/pull/17001))
- `[jest-each]` [**BREAKING**] Keep a `.` that follows a `$variable` but is not part of its key path, so `v$major.$minor` is no longer printed as `v12` ([#16643](https://github.com/jestjs/jest/pull/16643))
- `[jest-each]` [**BREAKING**] Keep a `%` placeholder inside a printed param value (such as `%d` in `{format: '%d/%m'}`) out of the title interpolation, so it is no longer filled with the next value of the row ([#16559](https://github.com/jestjs/jest/pull/16559))
- `[jest-each]` [**BREAKING**] Replace every `%#`, `%$` and `$#` in `test.each` and `describe.each` titles, not just the first one, and leave a `$#` that comes from a value as it is ([#16865](https://github.com/jestjs/jest/pull/16865))
- `[jest-each]` [**BREAKING**] Use the longest matching column name in `test.each` and `describe.each` titles before reading nested properties. A row with a `'user.name'` key now shows its value for `$user.name` instead of the whole row or a nested `user.name`. With only a `user` key, `$users` now stays in the title. Update snapshots stored under affected titles. ([#16948](https://github.com/jestjs/jest/pull/16948))
- `[jest-environment-jsdom]` [**BREAKING**] Upgrade `jsdom` from v26 to v31. The optional canvas backend is now `@napi-rs/canvas` instead of `canvas` ([#16746](https://github.com/jestjs/jest/pull/16746))
- `[jest-environment-node, jest-util]` Use each test file's own `globalsCleanup` mode instead of the mode of the first file that ran in the same process ([#16898](https://github.com/jestjs/jest/pull/16898))
- `[jest-environment-node]` [**BREAKING**] Run tests with an ordinary global object, which makes reading a global such as `Object` or `Promise` about 100 times faster. In strict mode, assigning to an undeclared variable now throws a `ReferenceError`, as it does in Node ([#16825](https://github.com/jestjs/jest/pull/16825))
- `[jest-haste-map, jest-runtime]` [**BREAKING**] Find the files that an ignore pattern accepts inside a directory whose own path the pattern rejects, as with `modulePathIgnorePatterns: ['<rootDir>/packages/(?!keep/)']`. The Node crawler dropped such a directory with everything in it, and the native `find` crawler and Watchman did not. Watch mode now sees such a directory too when it is deleted, moved or changed. A pattern that matches a directory and not the files in it, such as `/dist$`, no longer ignores those files. ([#17011](https://github.com/jestjs/jest/pull/17011))
- `[jest-haste-map]` [**BREAKING**] Crawl with the Node `fs` APIs by default when `haste` is set in the config without `forceNodeFilesystemAPI`, and when `jest-haste-map` is used on its own. `forceNodeFilesystemAPI: false` selects the `find` crawler ([#16726](https://github.com/jestjs/jest/pull/16726))
- `[jest-haste-map]` [**BREAKING**] Require `end()` in the `IHasteMap` interface. A custom haste map passed through `haste.hasteMapModulePath` should provide this method, which stops the watchers and returns a promise. ([#17021](https://github.com/jestjs/jest/pull/17021))
- `[jest-matcher-utils]` [**BREAKING**] Remove the `expectedCycles` and `receivedCycles` parameters of `replaceMatchedToAsymmetricMatcher`, which had no effect on the result ([#16908](https://github.com/jestjs/jest/pull/16908))
- `[jest-mock]` [**BREAKING**] Return mocks to their initial implementation in `mockReset`, `mockRestore`, `resetAllMocks` and `resetMocks`, instead of a function that returns `undefined`. For a spy, that is the original method ([#16984](https://github.com/jestjs/jest/pull/16984))
- `[jest-resolve, jest-runtime]` [**BREAKING**] Keep mocks of different relative paths apart when `moduleNameMapper` maps them to one file, and warn when a mock of an aliased name also applies to other names, or when an alias with the file name of a mocked path has no mock of its own. A mock of `./image1.png` no longer applies to `./image2.png`, to an alias such as `@/image1.png`, or to code that loads the mapped file directly: mock each name that the code under test loads, or mock the mapped file to cover all of them ([#16775](https://github.com/jestjs/jest/pull/16775))
- `[jest-resolve, jest-runtime]` [**BREAKING**] Load Jest's own modules and their dependencies with the default resolver, so a custom `resolver` no longer has to handle them ([#16656](https://github.com/jestjs/jest/pull/16656))
- `[jest-resolve, jest-runtime]` Reuse module and manual mock lookups between the test files a worker runs, instead of repeating them in every file ([#16782](https://github.com/jestjs/jest/pull/16782))
- `[jest-runner]` [**BREAKING**] Collect V8 coverage from code that `setupFiles` runs. Coverage percentages can change, so a `coverageThreshold` that passed before can fail. ([#17019](https://github.com/jestjs/jest/pull/17019))
- `[jest-runner]` [**BREAKING**] Exit with code 1 if a test calls `process.exit(0)` while tests run in band ([#16835](https://github.com/jestjs/jest/pull/16835))
- `[jest-runner]` [**BREAKING**] Throw if `testEnvironmentOptions` has a function and the tests run in workers, instead of leaving the function out of the options ([#16910](https://github.com/jestjs/jest/pull/16910))
- `[jest-runtime]` [**BREAKING**] Decode percent-encoding in a relative or absolute `import` specifier, as Node does: `import './a%20b.mjs'` now loads the file `a b.mjs`, where it failed with a module-not-found error. `jest.unstable_mockModule` decodes its specifier the same way ([#16721](https://github.com/jestjs/jest/pull/16721))
- `[jest-runtime]` [**BREAKING**] Evaluate an ESM graph that contains top-level `await` in the order Node does, and only after the whole graph has linked. A sibling of a module with top-level `await` could run too early, and modules could run before a link error surfaced. Such a graph also compiles each module once now; a deep graph compiled the modules above the `await` once per ancestor. The CommonJS dependencies of such a graph now run before all its ES modules, as they do in a graph without top-level `await`; an ES module could run before a CommonJS module that a later `import` loads ([#16737](https://github.com/jestjs/jest/pull/16737))
- `[jest-runtime]` [**BREAKING**] Importing JSON without `with {type: 'json'}` throws `ERR_IMPORT_ATTRIBUTE_MISSING`, as it does in Node ([#16631](https://github.com/jestjs/jest/pull/16631))
- `[jest-runtime]` [**BREAKING**] Report the error codes of Node when an `import` does not resolve: `ERR_MODULE_NOT_FOUND` for a missing file or package, `ERR_UNKNOWN_BUILTIN_MODULE` for an unknown `node:` specifier and `ERR_UNSUPPORTED_ESM_URL_SCHEME` for a URL scheme other than `file:` and `data:`. All three had the code `MODULE_NOT_FOUND`, which stays the code of a failed `require()` ([#16721](https://github.com/jestjs/jest/pull/16721))
- `[jest-runtime]` [**BREAKING**] Run a CJS module that throws when imported from ESM only once. A later `import` of it rethrows the same error, as in Node, where the module ran again on every import ([#16720](https://github.com/jestjs/jest/pull/16720))
- `[jest-runtime]` [**BREAKING**] Stop adding the `node` export condition to `require()` when the test environment declares its own `exportConditions()`, so `jest-environment-jsdom` resolves the `browser` entry of a package that lists `node` first ([#16476](https://github.com/jestjs/jest/issues/16476)) ([#16490](https://github.com/jestjs/jest/pull/16490))
- `[jest-snapshot]` [**BREAKING**] `toMatchSnapshot` and `toThrowErrorMatchingSnapshot` throw when the hint is not a string ([#16634](https://github.com/jestjs/jest/pull/16634))
- `[jest-snapshot]` [**BREAKING**] Drop support for Prettier 1 and 2. Writing inline snapshots needs Prettier 3 or later, or `prettierPath: null`. Also indent inline snapshots by 2 spaces if the Prettier config has no `tabWidth`, instead of 1, and format each project with its own Prettier ([#16834](https://github.com/jestjs/jest/pull/16834))
- `[jest-snapshot]` [**BREAKING**] Require the test identity in `SnapshotState.clear()` ([#16884](https://github.com/jestjs/jest/pull/16884))
- `[pretty-format]` [**BREAKING**] Print `BigInt64Array`, `BigUint64Array`, `Float16Array` and `SharedArrayBuffer` as lists of their items, like the other typed arrays and `ArrayBuffer`, instead of as objects with index keys (or, with `min`, without their type name) ([#16771](https://github.com/jestjs/jest/pull/16771))
- `[pretty-format]` [**BREAKING**] Print `Number`, `String`, `Boolean`, `BigInt` and `Symbol` wrapper objects with the primitive they wrap, so a failing assertion shows `[Number: 1]` instead of `Number {}` ([#16409](https://github.com/jestjs/jest/pull/16409))
- `[pretty-format]` [**BREAKING**] Print the bytes of `ArrayBuffer` and `DataView` values created in another realm, and print detached ones as empty instead of throwing ([#16589](https://github.com/jestjs/jest/pull/16589))
- `[pretty-format]` [**BREAKING**] Print the entries of web API classes that hold key-value pairs, such as `FormData`, `Headers` and `URLSearchParams`, which used to print as empty ([#16894](https://github.com/jestjs/jest/pull/16894))
- `[pretty-format]` Add a `BlobAndFile` plugin, which prints the `size` and `type` of `Blob` objects, and also the `name` of `File` objects. It skips mocks that only inherit the prototype ([#16700](https://github.com/jestjs/jest/pull/16700))

### Fixes

- `[@jest/console]` Indent every line of a message that is logged inside `console.group()`, as Node does, so objects, tables and other output with several lines keep their shape ([#16955](https://github.com/jestjs/jest/pull/16955))
- `[@jest/console]` Pass the label of `console.timeLog` to `util.format` as an argument, so a label such as `step %d` is no longer read as a format string that consumes the logged data ([#16645](https://github.com/jestjs/jest/pull/16645))
- `[@jest/core, @jest/reporters, jest, jest-cli]` Accept `node-notifier` v11 and v12 as the optional peer dependency ([#16629](https://github.com/jestjs/jest/pull/16629))
- `[@jest/core, @jest/reporters]` Group V8 coverage results by URL and compiled code as they arrive, keeping each distinct result once with a count and merging once per script at the end, and clear `v8Coverage` from test results after reporters have seen them, so duplicated raw V8 coverage is not retained on large codebases with `--coverageProvider=v8` ([#16452](https://github.com/jestjs/jest/pull/16452))
- `[@jest/core, @jest/reporters]` Run all tests when pressing `a` in watch mode, also if Jest started with `--findRelatedTests` or `--runTestsByPath`, or a watch plugin set `findRelatedTests`. After `a` or `c`, a pattern entered with `p` is no longer ignored in favor of those file paths, and the summary no longer says `within paths` when there are none ([#17057](https://github.com/jestjs/jest/pull/17057))
- `[@jest/core, expect, jest-diff, jest-docblock, jest-matcher-utils, jest-message-util, jest-runtime, jest-snapshot, pretty-format]` Avoid slow regular expressions when parsing or formatting long text ([#16654](https://github.com/jestjs/jest/pull/16654))
- `[@jest/core, jest-config]` Keep running when the config file sets `watch` or `watchAll`, instead of failing with "AggregatedResult must be present after test run is complete", and use half of the available cores by default, as `--watch` does. `watchAll` in the config file together with `--onlyChanged`, `--lastCommit`, `--changedSince`, `--changedFilesWithAncestor` or `--onlyFailures` is now an error, as it is with `--watchAll`. `runCLI` from `@jest/core` also rejects these options together with `watchAll: true` in its arguments. `--listTests` and `--collectTests` now turn watch mode off, also with `--watch` or `--watchAll`, so they print the tests and exit. With `--watch` they now print all tests instead of only those related to changed files. A run with `--watch` followed by `--watchAll=false`, which turns watch mode off, now exits with the code of the test run instead of always with 0, and by default uses all available cores but one instead of half ([#17022](https://github.com/jestjs/jest/pull/17022))
- `[@jest/core, jest-runner]` Print the `cause` and the `errors` of an error that a test file throws while loading, also when tests run in workers ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[@jest/core, jest-runner]` Show the original suite error when a file registers no tests or all its tests are skipped or filtered out. Count the suite as failed in the summary and `--json` output. ([#17028](https://github.com/jestjs/jest/pull/17028))
- `[@jest/core, jest-runner]` Stop test workers before generating coverage with `--bail` and run reporters and global teardown only once ([#16784](https://github.com/jestjs/jest/pull/16784))
- `[@jest/core]` Call `onRunComplete` of the reporters and keep the original error if a test runner throws a circular object or a `BigInt`. Jest failed with a `TypeError` from `JSON.stringify` before. If a runner throws a symbol or a function, `runExecError` now has a message ([#17098](https://github.com/jestjs/jest/pull/17098))
- `[@jest/core]` Exit with code 1 and print an error if the process ends before the test run finished, for example while Jest still waits for a promise of a custom reporter or `globalTeardown` ([#17105](https://github.com/jestjs/jest/pull/17105))
- `[@jest/core]` Remove the `--detectOpenHandles` fallback for environments without `WeakRef` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[@jest/core]` Report `testExecError` in band as from workers: `type` is always set, and a thrown string becomes an object with `message` and `stack` ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[@jest/core]` Report an error that stops watch mode from starting when the config has deprecation warnings, such as two watch plugins with the same key. Before, Jest exited with code 0 and no message, both after the user pressed Enter at the prompt and without a terminal, where there is no prompt. The prompt also restores stdin when it ends, so Ctrl-C still works in a program that calls `runCLI` and gets such an error ([#17072](https://github.com/jestjs/jest/pull/17072))
- `[@jest/core]` Report coverage for all files when a watch mode run follows a run of only changed files, for example after pressing `a` in `jest --watch --coverage`. The later run still limited coverage to the changed files of the earlier run ([#17035](https://github.com/jestjs/jest/pull/17035))
- `[@jest/core]` Restore `process.stdout` and `process.stderr` and stop the status timer of the default reporter when another reporter throws. `runCLI` no longer keeps the process alive after such an error ([#17064](https://github.com/jestjs/jest/pull/17064))
- `[@jest/core]` Run a test with special characters in its name or in the path of its file, such as `adds (1)` or `[id].test.js`, when going through failing tests or snapshots with `i` in watch mode. Such a test did not run, and the interactive mode counted it as done ([#17058](https://github.com/jestjs/jest/pull/17058))
- `[@jest/core]` Run the tests again in watch mode when a file changes while a run is in progress, at most twice in a row, and keep watching after a run throws, e.g. in `globalSetup` ([#16562](https://github.com/jestjs/jest/pull/16562))
- `[@jest/core]` Run the tests once in watch mode when a changed file belongs to several projects ([#16759](https://github.com/jestjs/jest/pull/16759))
- `[@jest/core]` Show the real error if a custom reporter throws something other than an error, or an error with a read-only message, when Jest loads or creates it ([#17096](https://github.com/jestjs/jest/pull/17096))
- `[@jest/core]` Speed up `--findRelatedTests` on Windows by normalizing the project's file paths only once per search. ([#16956](https://github.com/jestjs/jest/pull/16956))
- `[@jest/core]` Stop `--clearCache` from creating the cache directory again, and `--showConfig` from running the `filter` module, when the output is redirected to a file ([#16756](https://github.com/jestjs/jest/pull/16756))
- `[@jest/core]` Stop a run in watch mode when the user presses `q`, or another key that stops runs, if an `onTestRunComplete` hook of a watch plugin started that run. Before, the run continued until its end ([#17056](https://github.com/jestjs/jest/pull/17056))
- `[@jest/core]` Stop a run that finds no tests or no repository at that point. It no longer calls reporters or writes `--outputFile`, wherever its output goes. Before, it could still do both if its output went to a file or to a pipe that had not drained ([#17053](https://github.com/jestjs/jest/pull/17053))
- `[@jest/core]` Store a plain copy of the error of a test file that failed to run, so `--runInBand` no longer keeps the test file's environment in memory for the rest of the run ([#16714](https://github.com/jestjs/jest/pull/16714))
- `[@jest/core]` Use the pattern entered with `p` in watch mode after starting with `--findRelatedTests` or `--runTestsByPath`, instead of running the tests for those file paths again. The same applies to a watch plugin that passes `testPathPatterns` to `updateConfigAndRun` without `findRelatedTests` and `nonFlagArgs`. Pressing `i` to go through failing tests or snapshots now also runs one file at a time after such a start, and pressing `o` no longer keeps the file paths for later runs ([#17102](https://github.com/jestjs/jest/pull/17102))
- `[@jest/core]` When `--collectTests` matches no test files, run the configured `testResultsProcessor` with or without `--json`. With `--json`, write empty results with a valid `startTime` to stdout or `--outputFile`. ([#16933](https://github.com/jestjs/jest/pull/16933))
- `[@jest/core]` When `--findRelatedTests` finds no tests, list the paths it skipped because Jest doesn't know them (for example a file outside `roots`), so a pre-commit hook using `--passWithNoTests` no longer passes without saying why ([#16619](https://github.com/jestjs/jest/pull/16619))
- `[@jest/diff-sequences]` Compare sequences with fewer function calls and branches. Finding the common lines after 40% of 2,000 lines are deleted takes 2.8 ms instead of 4.1 ms, and comparing two unrelated texts of 8,000 characters takes 363 ms instead of 464 ms ([#16817](https://github.com/jestjs/jest/pull/16817))
- `[@jest/environment-jsdom-abstract]` Pass the `userAgent` option to jsdom 28 and newer, which removed `ResourceLoader` ([#16630](https://github.com/jestjs/jest/pull/16630))
- `[@jest/environment-jsdom-abstract]` Print each error that jsdom 27 and newer reports once instead of twice ([#16936](https://github.com/jestjs/jest/pull/16936))
- `[@jest/expect-utils, @jest/get-type, @jest/snapshot-utils, expect, jest-circus, jest-diff, jest-jasmine2, jest-matcher-utils, jest-message-util, jest-snapshot, jest-util, pretty-format]` Keep using the original `Object`, `Array` and `ArrayBuffer` when a test replaces them, which also makes equality checks and value formatting faster inside test files ([#16770](https://github.com/jestjs/jest/pull/16770))
- `[@jest/expect-utils, jest-matcher-utils]` Show the non-index properties of arrays when they are the only difference in a failed `toBe`, `toEqual`, `toStrictEqual`, `toMatchObject` or `toHaveProperty` assertion, instead of printing the same text for both values ([#16907](https://github.com/jestjs/jest/pull/16907))
- `[@jest/expect-utils, jest-mock]` Fix `spyOn` typings for overloaded methods so `mockReturnValue`, `mockResolvedValue`, and `mockRejectedValue` (and their `*Once` variants) accept any overload's return or resolved value instead of collapsing to the last overload ([#16191](https://github.com/jestjs/jest/pull/16191))
- `[@jest/expect-utils]` Compare boxed `BigInt` and `Symbol` objects by the value they wrap, so `expect(Object(1n)).toEqual(Object(2n))` no longer passes ([#16622](https://github.com/jestjs/jest/pull/16622))
- `[@jest/expect-utils]` Compare large nested objects faster in `toEqual`, `toStrictEqual` and `toMatchObject` ([#16798](https://github.com/jestjs/jest/pull/16798))
- `[@jest/expect-utils]` Fix a stack overflow when comparing nested circular iterables, such as a Set containing a Map that references itself ([#16954](https://github.com/jestjs/jest/pull/16954))
- `[@jest/expect-utils]` Ignore extra non-index properties of arrays in `toMatchObject` and in snapshot property matchers, so that `expect({a: 'ab'.match(/a/)}).toMatchObject({a: ['a']})` passes. A `.not.toMatchObject` assertion that passed only because of such a property now fails ([#16907](https://github.com/jestjs/jest/pull/16907))
- `[@jest/expect-utils]` Ignore the insertion order of named array properties in `toStrictEqual` while still comparing their values and the positions of array holes. ([#17031](https://github.com/jestjs/jest/pull/17031))
- `[@jest/expect-utils]` Match a circular reference in `toMatchObject` when it leads back to the two objects that are already being compared. This accepts some circular objects that were wrongly rejected, such as ones with extra properties, and compares objects that link to each other much faster. A `.not.toMatchObject` assertion that relied on the wrong result can now fail ([#16998](https://github.com/jestjs/jest/pull/16998))
- `[@jest/expect-utils]` Print the diff instead of throwing a `RangeError` when `toMatchObject` fails on objects with circular references inside arrays ([#16702](https://github.com/jestjs/jest/pull/16702))
- `[@jest/expect-utils]` Report a normal mismatch in `toMatchObject` when a nested value is `null` or `undefined` and the expected object contains a circular reference ([#16789](https://github.com/jestjs/jest/pull/16789))
- `[@jest/expect-utils]` Treat an iterator as equal to itself in all matchers, without consuming it ([#16822](https://github.com/jestjs/jest/pull/16822))
- `[@jest/pattern, @jest/snapshot-utils]` Exclude `src`, `tsconfig.json`, and `api-extractor.json` from published packages ([#16642](https://github.com/jestjs/jest/pull/16642))
- `[@jest/reporters, @jest/test-result, @jest/test-sequencer, babel-plugin-jest-hoist, jest, jest-cli, jest-resolve-dependencies, jest-util, jest-validate]` Declare every dependency that the published types use. `jest` now also declares `jest-config`, which it loads at runtime ([#16889](https://github.com/jestjs/jest/pull/16889))
- `[@jest/reporters, @jest/test-result, jest-runtime]` Update `collect-v8-coverage` to 1.0.4, so a worker no longer keeps the compiled code of every finished test file when `coverageProvider` is `v8` ([#16647](https://github.com/jestjs/jest/pull/16647))
- `[@jest/reporters, babel-plugin-jest-hoist, jest-each, jest-util, jest-watcher]` Fix errors in the published types. Those of `@jest/reporters`, `jest-util` and `jest-watcher` no longer need `esModuleInterop` or `allowSyntheticDefaultImports`. In `babel-plugin-jest-hoist` and `jest-each`, the Babel and globals parameters had an invalid type, so TypeScript now checks the argument of `each.withGlobal` ([#16889](https://github.com/jestjs/jest/pull/16889))
- `[@jest/reporters, jest-config, jest-runtime]` Update `glob` to v15 ([#16629](https://github.com/jestjs/jest/pull/16629))
- `[@jest/reporters]` Check glob coverage thresholds faster in projects with many files ([#16804](https://github.com/jestjs/jest/pull/16804))
- `[@jest/reporters]` Collect untested files from a project's own `collectCoverageFrom` when the global config does not set one, so `--coverage` reports untested files across tested projects in a multi-project run ([#16359](https://github.com/jestjs/jest/pull/16359))
- `[@jest/reporters]` Count hits correctly when a custom reporter extends `CoverageReporter`. With Babel coverage, it shared objects with Jest's own reporter, so both reported too many hits for files that several test files load ([#17036](https://github.com/jestjs/jest/pull/17036))
- `[@jest/reporters]` Don't change how the main process handles uncaught errors when coverage of untested files is collected without workers ([#16874](https://github.com/jestjs/jest/pull/16874))
- `[@jest/reporters]` Don't tell an `npx jest` run to update snapshots with `npm run npx -- -u` ([#16580](https://github.com/jestjs/jest/pull/16580))
- `[@jest/reporters]` Exit unsuccessfully when a requested coverage report cannot be written ([#16595](https://github.com/jestjs/jest/pull/16595))
- `[@jest/reporters]` Exit up to 100 ms sooner by canceling the default reporter's pending timers when the run completes ([#16827](https://github.com/jestjs/jest/pull/16827))
- `[@jest/reporters]` Keep the `RUNS` line of the right project in the status when a test file runs in several projects at the same time ([#17063](https://github.com/jestjs/jest/pull/17063))
- `[@jest/reporters]` Look up which files already have V8 coverage in a set when collecting coverage for untested files, instead of scanning every test file's results once per file ([#16723](https://github.com/jestjs/jest/pull/16723))
- `[@jest/reporters]` Match `coverageThreshold` paths to the exact file or files inside the directory so similarly named files and directories do not affect the threshold ([#16773](https://github.com/jestjs/jest/pull/16773))
- `[@jest/reporters]` Match relative `coverageThreshold` globs correctly when the working directory contains glob characters such as brackets ([#16780](https://github.com/jestjs/jest/pull/16780))
- `[@jest/reporters]` Merge Babel coverage faster when many test files load the same modules ([#16814](https://github.com/jestjs/jest/pull/16814))
- `[@jest/reporters]` Print each failed test file in `GitHubActionsReporter` with its own console output, and use the `rootDir` and the `verbose` option of its own project ([#17065](https://github.com/jestjs/jest/pull/17065))
- `[@jest/reporters]` Print emoji and other characters outside the BMP correctly in the summary of all failing tests, and print the summary faster ([#16755](https://github.com/jestjs/jest/pull/16755))
- `[@jest/reporters]` Print what a test file writes to `process.stdout` together with its result, and stop losing that output with `--forceExit` ([#16755](https://github.com/jestjs/jest/pull/16755))
- `[@jest/reporters]` Report obsolete snapshots and snapshot files as `marked obsolete` to match the order of the other snapshot statuses ([#16433](https://github.com/jestjs/jest/pull/16433))
- `[@jest/reporters]` Report the right lines with V8 coverage for an untransformed file with a shebang, and for a file that projects transform differently. A file whose transformer returns no source map is now reported with the lines of the compiled code, so its coverage percentages can change ([#16666](https://github.com/jestjs/jest/pull/16666))
- `[@jest/reporters]` Show the original source in V8 coverage HTML reports when the file is not on disk but the source map or the transformer has its contents ([#16666](https://github.com/jestjs/jest/pull/16666))
- `[@jest/reporters]` Start coverage workers only for the files that still need coverage ([#16799](https://github.com/jestjs/jest/pull/16799))
- `[@jest/reporters]` Stop `CoverageReporter` from adding `text-summary` to an empty `coverageReporters` array in the global config ([#17062](https://github.com/jestjs/jest/pull/17062))
- `[@jest/reporters]` Suggest `npm run <script> -- -u` for every script, because `npm prepublish` and similar commands do not exist ([#16886](https://github.com/jestjs/jest/pull/16886))
- `[@jest/reporters]` Update `@bcoe/v8-coverage` to v1 ([#16629](https://github.com/jestjs/jest/pull/16629))
- `[@jest/reporters]` Write the V8 coverage report when a source map or a source file is missing, instead of failing the run ([#16666](https://github.com/jestjs/jest/pull/16666))
- `[@jest/schemas]` Allow `testMatch: null` in the config type and schema, which removes the `testMatch` of a preset ([#17099](https://github.com/jestjs/jest/pull/17099))
- `[@jest/snapshot-utils, jest-message-util, jest-snapshot, pretty-format]` Load faster in every test file: import the used functions of `graceful-fs` and `path` by name, which avoids a copy of the whole module, and load `ansi-styles` in `pretty-format` only when `highlight` is on. A test that mocks `fs.existsSync` no longer affects how `jest-snapshot` matches a stored snapshot ([#17017](https://github.com/jestjs/jest/pull/17017))
- `[@jest/snapshot-utils]` Replace the `natural-compare` dependency with `natural-compare-lite`, which sorts the keys of a snapshot file the same way ([#17017](https://github.com/jestjs/jest/pull/17017))
- `[@jest/source-map]` Format a stack trace without copying every frame. For a file that Jest did not transform, read the file and its source map once per worker instead of once per test file ([#16706](https://github.com/jestjs/jest/pull/16706))
- `[@jest/source-map]` Keep `[as method]` in stack frames when the function and method names have equal length ([#16654](https://github.com/jestjs/jest/pull/16654))
- `[@jest/transform]` Don't write transformed code to the cache directory when `cache` is disabled (e.g. `--no-cache`), unless it replaces an existing entry; source maps are still written ([#16464](https://github.com/jestjs/jest/pull/16464))
- `[@jest/transform]` Include the transformer file's contents in the default transform cache key, so editing a transformer without its own `getCacheKey` invalidates previously transformed output ([#16616](https://github.com/jestjs/jest/pull/16616))
- `[@jest/transform]` Key the transform cache on `instrument`, so a run with coverage no longer reads uninstrumented code cached under a transformer's `getCacheKey` that ignores it ([#16722](https://github.com/jestjs/jest/pull/16722))
- `[@jest/transform]` Limit stack traces to 10 frames while a synchronous transformer runs, instead of the 100 a test run uses. Babel reads a stack for every file, so this speeds up transforms that are not cached. An error from the transformer still shows the file that imports the failing module ([#16947](https://github.com/jestjs/jest/pull/16947))
- `[@jest/transform]` Remove the check for `module.stripTypeScriptTypes()`, which every supported Node.js version has ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[@jest/transform]` Replace a file's old transform in memory when the edited file is transformed again the same way, instead of keeping every version ([#16787](https://github.com/jestjs/jest/pull/16787))
- `[@jest/transform]` Resolve the real path of a transformed file with one `lstat` and a `realpath` per directory. Only symlinked and missing files get a `realpath` of their own. If a file system accepts several spellings of a file name, such as a different case, a transformer now sees the one the import used, and `babel` coverage can list the file twice, as `v8` does ([#16951](https://github.com/jestjs/jest/pull/16951))
- `[@jest/transform]` Return `sourceMapPath: null` for code read from the transform cache when the transform wrote no source map, as a fresh transform does, instead of the path of a file that does not exist ([#16722](https://github.com/jestjs/jest/pull/16722))
- `[@jest/transform]` Treat `EPERM` as a cache miss on Windows during cache read to tolerate concurrent worker file renames ([#16535](https://github.com/jestjs/jest/pull/16535))
- `[@jest/transform]` Use Node's built-in `module.registerHooks()` instead of `pirates` to transform `globalSetup`, `globalTeardown`, runners and test environments. CommonJS files can still `require` a transformed file without its extension, such as `helper.ts` through `./helper` ([#16703](https://github.com/jestjs/jest/pull/16703))
- `[@jest/transform]` Write transform cache files with fewer file system calls, which makes runs without a cache faster, and drop the `write-file-atomic` dependency ([#16760](https://github.com/jestjs/jest/pull/16760))
- `[*]` Update `@types/node` to v22 and use `@tsconfig/node22` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[babel-plugin-jest-hoist]` Fix `jest.mock(name, factory)` with a module name that is not a string. The call was hoisted above the variable that holds the name and threw when the test file ran. A constant with a value that has no side effects is now hoisted with the call, and any other variable of the same scope fails with an error that names it. An object or array that the code between its declaration and the call uses is rejected too, since that code can fill it, and so is a module name that reads a value that the code above the call sets, such as `process.env.FILE`. A function that the module name calls gets the same check for the variables that it reads. An object that a method call above the call can fill, or that a function declaration writes to, is rejected as well. With targets that compile `async` functions and generators away, a variable in a module name inside such a function can be rejected where it worked before ([#17020](https://github.com/jestjs/jest/pull/17020))
- `[babel-plugin-jest-hoist]` Fix `ReferenceError: Cannot access 'base' before initialization` when a `jest.mock` factory uses a constant that reads another variable, as in `const base = 1; const value = {base};`. The plugin now hoists both constants. A constant with `as const`, `satisfies` or `!` around its whole value is now accepted when it is declared below the `jest.mock` call too ([#16965](https://github.com/jestjs/jest/pull/16965))
- `[babel-plugin-jest-hoist]` Fix `ReferenceError: require is not defined` when a hoisted call, such as `jest.mock`, is in an ES module. The plugin now imports `jest` from `@jest/globals` when the output keeps ES modules ([#16958](https://github.com/jestjs/jest/pull/16958))
- `[babel-plugin-jest-hoist]` Fix a crash when a `jest.mock` factory uses a variable that is declared together with other variables. A hoisted variable keeps its comments, and its `export` when the output keeps ES modules ([#16963](https://github.com/jestjs/jest/pull/16963))
- `[babel-plugin-jest-hoist]` Fix an exported constant that a `jest.mock` factory uses, as in `export const value = 1; jest.mock('./a', () => value);`. With CommonJS output, the modules that imported it got `undefined` ([#16966](https://github.com/jestjs/jest/pull/16966))
- `[babel-plugin-jest-hoist]` Fix mock factories that use `jest` imported from `@jest/globals`. With CommonJS output the factory could run before `@jest/globals` was loaded and throw, and the plugin rejected the factory when the `jest.mock` call was inside a function. A factory can now also use `jest` through a namespace import, and the other exports of `@jest/globals` such as `expect`, whatever the order of the imports. A factory that writes to such an import, or uses the `default` property of the namespace, now fails with an error that names the import ([#16962](https://github.com/jestjs/jest/pull/16962))
- `[babel-plugin-jest-hoist]` Hoist calls such as `jest.mock` to the top of a class static block, where they stayed in place before. A conditional statement that holds such calls is hoisted there as in any block. A call or a conditional statement in a static block that uses `this` or `super` outside of a mock factory is rejected with an error that names `jest.doMock`, when the output keeps static blocks. Such a call, for example `jest.mock(this.file, () => 1)`, worked before: directly in the static block it stayed in place, and in a block within it, it moved to the top of that block. A constant that a mock factory uses now stays in its `switch` case, where it moved above the `switch` before and could clash with a variable of the same name. A factory that uses a variable that another `case` declares is rejected with "Invalid variable access", also when the factory is after the `switch`. A constant below the `switch` that reads a variable of a `case` is rejected with an error that names the variable ([#16964](https://github.com/jestjs/jest/pull/16964))
- `[babel-plugin-jest-hoist]` Speed up `babel-plugin-jest-hoist`. A file without a hoisted call is no longer traversed a second time, a file with hoisted calls is traversed only where they are, most statements are rejected before a path is created, and the checks for `@jest/globals` imports and for conditional mocks no longer repeat their work for each mock in a file ([#16949](https://github.com/jestjs/jest/pull/16949))
- `[create-jest]` Replace the config of the project that `create-jest` runs for, not one in the current directory, and give the new file an extension that fits its content. Fail if the project has more than one config file, and replace a config that is a symbolic link instead of the file it points to. ([#16923](https://github.com/jestjs/jest/pull/16923))
- `[expect, jest-environment-node]` Clean up objects that a test file creates and puts on `globalThis`. `globalsCleanup` skipped plain objects, arrays, class instances and functions, so `'on'` did not release their memory and `'soft'` did not warn about them. `'soft'` still does not warn about arrays. With `'on'`, an assertion that finishes after its test file ended now fails with an error that points at it ([#16691](https://github.com/jestjs/jest/pull/16691))
- `[expect]` Avoid converting thrown values and promise rejections to strings unless `toThrow` needs to match text. Values without a string representation now fail string and regular expression matches without throwing a conversion error. ([#17052](https://github.com/jestjs/jest/pull/17052))
- `[expect]` Compare circular `Error.cause` chains in `toThrow` without overflowing the call stack ([#16774](https://github.com/jestjs/jest/pull/16774))
- `[expect]` Compare the properties of functions and classes in `expect.objectContaining` and `expect.not.objectContaining` again. Since Jest 30 neither of them matched a function ([#17048](https://github.com/jestjs/jest/pull/17048))
- `[expect]` Create the matchers of `.not`, `.resolves` and `.rejects` on first use, which makes `expect()` calls faster ([#16826](https://github.com/jestjs/jest/pull/16826))
- `[expect]` Make assertions on primitive values faster by not capturing a stack trace for them ([#16806](https://github.com/jestjs/jest/pull/16806))
- `[expect]` Make the built-in matchers format their messages with `this.utils`, so a custom matcher that calls one with its own `utils` controls how it prints. The `this.utils` object that matchers receive is now frozen ([#13567](https://github.com/jestjs/jest/pull/13567))
- `[expect]` Print the arguments of the received call, not its index, in the failure message of a negated `toHaveBeenCalledWith`, `toHaveBeenLastCalledWith` or `toHaveBeenNthCalledWith` on a mock that was called once ([#16426](https://github.com/jestjs/jest/pull/16426))
- `[expect]` Report "any() expects to be passed a constructor function" when `expect.any()` is given an arrow function, a method or another value that cannot be used with `instanceof`, instead of throwing the engine's bare `TypeError` ([#16864](https://github.com/jestjs/jest/pull/16864))
- `[expect]` Report `You must provide an object to ObjectContaining, not 'null'.` for `expect.objectContaining(null)` and `expect.not.objectContaining(null)`, instead of `Cannot convert undefined or null to object`. As with any other non-object sample, this error is thrown whatever value is received; before, a received non-object such as `'x'` returned `false`. ([#16925](https://github.com/jestjs/jest/pull/16925))
- `[expect]` Report a matcher error when `toBeInstanceOf` or `toThrow` is given a function that cannot be used with `instanceof`, such as an arrow function or a method, instead of throwing the engine's bare `TypeError` ([#16772](https://github.com/jestjs/jest/pull/16772))
- `[expect]` Report a matcher error when the value passed to `expect` is not iterable in `toContain` and `toContainEqual`, instead of `TypeError: received is not iterable` ([#16957](https://github.com/jestjs/jest/pull/16957))
- `[expect]` Report the thrown or rejected value when `toThrow` expects an error object and receives `null` or `undefined`. ([#17030](https://github.com/jestjs/jest/pull/17030))
- `[jest-changed-files]` Replace the `execa` dependency with `tinyexec`, which has no dependencies ([#16853](https://github.com/jestjs/jest/pull/16853))
- `[jest-circus, jest-jasmine2, jest-runner]` Keep values such as `Map`, `Set`, `Date`, `RegExp`, `NaN` and `Infinity` in `failureDetails`, where reporters received `{}` or `null` ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[jest-circus, jest-jasmine2, jest-runner]` Limit the `failureDetails` of a test to about 100,000 values, also when tests run in band. The first value over the limit, and binary data over 100,000 bytes, become `[Truncated]`. Values that cannot be copied, such as a detached `ArrayBuffer`, become `[Could not be copied]` ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[jest-circus, jest-jasmine2, jest-runner]` Pass functions and symbols in `failureDetails` as strings, such as `[Function foo]`, also when tests run in band. Reporters receive the same values in band and from workers ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[jest-circus, jest-jasmine2, jest-runner]` Stop keeping the environment of a test file in memory after a test fails with a function, a getter or an object with a symbol key in the values it compared ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[jest-circus, jest-runtime]` Reference-count active test scopes in `TestState` so overlapping `test.concurrent` tests and hooks no longer throw `outside of the scope of the test code` on lazy `require()`, dynamic `import()`, or fake timer APIs, and skip entering test code on `test_fn_start` when a `before*` hook has already failed ([#16603](https://github.com/jestjs/jest/pull/16603))
- `[jest-circus]` Disable each test file's `AsyncLocalStorage` when the file finishes, so a worker on Node versions before 24 no longer gets slower with every test file it runs ([#16553](https://github.com/jestjs/jest/pull/16553))
- `[jest-circus]` Do not crash with `--collectTests` when a promise is rejected while a test file loads. The rejection is not reported, because a test could handle it ([#17069](https://github.com/jestjs/jest/pull/17069))
- `[jest-circus]` Fix a memory leak where a socket or timer left open by a test kept the whole test file in memory ([#16732](https://github.com/jestjs/jest/pull/16732))
- `[jest-circus]` Identify unhandled promise rejections in failure output and show the original rejection reason as the cause ([#16596](https://github.com/jestjs/jest/pull/16596))
- `[jest-circus]` Remove the process error listeners and disable the test execution context when a test file or a `setupFilesAfterEnv` file throws while loading, so the file's environment can be garbage collected ([#16712](https://github.com/jestjs/jest/pull/16712))
- `[jest-circus]` Report `beforeAll` failures only for tests that would run. `--collect-tests` now matches execution for `describe.only` inside `describe.skip`. Blocks with only `test.todo` tests now skip both `beforeAll` and `afterAll`, just like blocks with only skipped tests. If a file opens a resource at the top level and closes it in `afterAll`, move the setup into `beforeAll` so the two hooks run together ([#16790](https://github.com/jestjs/jest/pull/16790))
- `[jest-circus]` Report errors outside of tests with `--collectTests`, for example for a hook in a `describe` block without tests. Jest collected the file and exited with code 0 before ([#17069](https://github.com/jestjs/jest/pull/17069))
- `[jest-circus]` Run files with many tests faster: keep the `jest-circus` state in a module variable instead of reading it from the global object for every event, and stop collecting every test and hook under a `describe` block into arrays when the block finishes ([#16715](https://github.com/jestjs/jest/pull/16715))
- `[jest-circus]` Show backslashes in the returned value when a test returns something it shouldn't, and remove the `dedent` dependency ([#16857](https://github.com/jestjs/jest/pull/16857))
- `[jest-circus]` Stop creating an async context for each `beforeEach` and `afterEach` call, which lowers the memory a test file with those hooks uses while it runs ([#16753](https://github.com/jestjs/jest/pull/16753))
- `[jest-circus]` Update `pure-rand` to v8 ([#16629](https://github.com/jestjs/jest/pull/16629))
- `[jest-cli]` Load `yargs` only to print the help, the version or an error in the arguments, so that Jest starts faster ([#16828](https://github.com/jestjs/jest/pull/16828))
- `[jest-cli]` Print `--version` and `--help` without loading `@jest/core` ([#16769](https://github.com/jestjs/jest/pull/16769))
- `[jest-cli]` Update `yargs` to v18 ([#16696](https://github.com/jestjs/jest/pull/16696))
- `[jest-cli]` Use the last value when `--maxWorkers` is specified multiple times, instead of treating repeated values as an array ([#16532](https://github.com/jestjs/jest/pull/16532))
- `[jest-config]` Accept a single glob string for `testMatch` in individual project configurations, just as in the root configuration ([#16934](https://github.com/jestjs/jest/pull/16934))
- `[jest-config]` Correct the scaffolded `maxWorkers` description to match the implemented floor-and-clamp percentage formula ([#16466](https://github.com/jestjs/jest/pull/16466))
- `[jest-config]` Do not change the config object, the preset or `argv` when normalizing a config. Previously, Jest wrote resolved paths into `transform` and `reporters`, so configs that share these objects changed each other, and a frozen `transform` with `babel-jest` threw a `TypeError`. ([#17059](https://github.com/jestjs/jest/pull/17059))
- `[jest-config]` Do not write `rootDir` into the objects in `projects`, so a config that is read again from another directory gets the right `rootDir`. `globalConfig.projects` and `--showConfig` now show these objects as they are in the config ([#17060](https://github.com/jestjs/jest/pull/17060))
- `[jest-config]` Don't expand the globs in `projects` again for every project ([#16797](https://github.com/jestjs/jest/pull/16797))
- `[jest-config]` Expand `<rootDir>` in negated `testMatch` patterns so `!<rootDir>/generated/**` excludes tests in the project's `generated` directory ([#16742](https://github.com/jestjs/jest/pull/16742))
- `[jest-config]` Fix `--config <file>` throwing "Could not find a config file" when `cwd` has no discoverable config of its own (regression in 30.5.1) ([#16471](https://github.com/jestjs/jest/pull/16471))
- `[jest-config]` Look for a config inside a directory that is a symbolic link, as in any other directory. Jest took the link for a config file and loaded the `main` file of the package in it ([#17100](https://github.com/jestjs/jest/pull/17100))
- `[jest-config]` Read the config of a single project once instead of twice ([#16909](https://github.com/jestjs/jest/pull/16909))
- `[jest-config]` Replace the `parse-json` dependency with `JSON.parse`, and name the config file first when it can't be parsed ([#16858](https://github.com/jestjs/jest/pull/16858))
- `[jest-config]` Resolve modules from `<rootDir>` paths in `moduleDirectories` when the project directory contains glob characters such as parentheses or brackets ([#16743](https://github.com/jestjs/jest/pull/16743))
- `[jest-config]` Treat `<rootDir>` as a literal path in `testMatch` so Jest finds tests in directories with square brackets and in Windows paths containing folders such as `.work` or `(app)` ([#16686](https://github.com/jestjs/jest/pull/16686))
- `[jest-config]` Treat `<rootDir>` as a literal path in ignore patterns and `unmockedModulePathPatterns` so directory names such as `app (copy)` and `c++` no longer change or invalidate the regular expression ([#16728](https://github.com/jestjs/jest/pull/16728))
- `[jest-config]` Treat `undefined` config options as unset and use default values for them. Previously, this would overwrite defaults with `undefined`, causing crashes and other unexpected behavior. ([#16578](https://github.com/jestjs/jest/pull/16578))
- `[jest-config]` Use the default patterns when `testMatch` is `null` and `testRegex` is not set, instead of crashing with a `TypeError` ([#17061](https://github.com/jestjs/jest/pull/17061))
- `[jest-diff, jest-matcher-utils]` Print the `name`, `size` and `type` of `Blob` and `File` objects in failure messages, instead of `{}` in jsdom, and report a mock that only inherits the prototype as a mismatch instead of throwing a `TypeError` in Node ([#16700](https://github.com/jestjs/jest/pull/16700))
- `[jest-diff]` Print the diff for a `Set` or `Map` that contains a symbol, instead of failing the assertion with `TypeError: Cannot convert a Symbol value to a string` ([#16418](https://github.com/jestjs/jest/pull/16418))
- `[jest-diff]` Speed up diffs. Objects are formatted once instead of twice, so a diff of two arrays of 100 objects takes 1.5 ms instead of 2.4 ms. The time is no longer quadratic if the lines that both values have are in the same order, so a diff of two arrays of 200 objects that all changed takes 3.5 ms instead of 15.6 ms, and a diff of two arrays of 2,000 different numbers takes 1.8 ms instead of 33 ms. A diff of two texts of 20,000 characters with 1% changed takes 2.1 ms instead of 2.9 ms ([#16818](https://github.com/jestjs/jest/pull/16818))
- `[jest-each]` Expand `%$` to the one-based case number in `test.each` and `describe.each` titles for arrays of objects ([#16843](https://github.com/jestjs/jest/pull/16843))
- `[jest-each]` Read getters once and respect `toJSON` when formatting `%j` in parameterized test titles. ([#16919](https://github.com/jestjs/jest/pull/16919))
- `[jest-each]` Report an error for `.each` table headings with an empty column, such as `a||b`, and avoid exponential time when parsing headings with many columns ([#16675](https://github.com/jestjs/jest/pull/16675))
- `[jest-environment-node]` Keep native `Temporal` constructors in the sandbox realm so `Date.prototype.toTemporalInstant()` returns instances of the sandbox's `Temporal.Instant` ([#16504](https://github.com/jestjs/jest/pull/16504))
- `[jest-environment-node]` Load the globals that Node implements with undici, such as `Request` and `Headers`, only when a test uses them ([#16768](https://github.com/jestjs/jest/pull/16768))
- `[jest-haste-map, jest-resolve, jest-runtime]` Exclude benchmark files from the published packages ([#16813](https://github.com/jestjs/jest/pull/16813))
- `[jest-haste-map]` Don't keep the source of files with a single dependency in memory after indexing them in the main process ([#16796](https://github.com/jestjs/jest/pull/16796))
- `[jest-haste-map]` Fall back to the node crawler when the watchman client fails while a command is pending (for example when `watchman get-sockname` exits with an error), instead of leaving the crawl unsettled so that Jest exits with code 0 without running any tests ([#16566](https://github.com/jestjs/jest/pull/16566))
- `[jest-haste-map]` Index the first files without starting workers, so a small project or a few changed files no longer start a full worker pool ([#16796](https://github.com/jestjs/jest/pull/16796))
- `[jest-haste-map]` Keep the files of the other watch roots when watchman restarts or loses its state for one of several watch roots, instead of dropping them from the haste map until the cache is reset ([#16718](https://github.com/jestjs/jest/pull/16718))
- `[jest-haste-map]` Make the `find` crawler skip `node_modules` and VCS directories instead of walking them, stop it from hanging when `find` prints many errors, and match file extensions case-sensitively like the Node `fs` crawler ([#16716](https://github.com/jestjs/jest/pull/16716))
- `[jest-haste-map]` Notice a file whose content changed while its modification time stayed the same, when its size changed. The crawlers and watch mode compared only the modification time, so such a file kept its old dependencies and haste name. ([#17011](https://github.com/jestjs/jest/pull/17011))
- `[jest-haste-map]` Pick up files that change while Jest starts in watch mode. With watchman, the watcher subscribes from the clock of the initial crawl. Without it, the watcher starts before the crawl ([#16725](https://github.com/jestjs/jest/pull/16725))
- `[jest-haste-map]` Pick up files that change while the connection to watchman is lost in watch mode ([#16747](https://github.com/jestjs/jest/pull/16747))
- `[jest-haste-map]` Preserve newlines in filenames when discovering tests with native `find` ([#16592](https://github.com/jestjs/jest/pull/16592))
- `[jest-haste-map]` Read file modification times in the Node crawler without creating a `Date` for each file ([#16767](https://github.com/jestjs/jest/pull/16767))
- `[jest-haste-map]` Replace the `anymatch` dependency with a few lines of code ([#16860](https://github.com/jestjs/jest/pull/16860))
- `[jest-haste-map]` Skip files with extensions Jest does not track before reading their metadata when crawling ([#16800](https://github.com/jestjs/jest/pull/16800))
- `[jest-haste-map]` Skip reading `node_modules` directories in the Node filesystem crawler unless `haste.retainAllFiles` is enabled ([#16744](https://github.com/jestjs/jest/pull/16744))
- `[jest-haste-map]` Start watch mode when Watchman is installed and its crawl fails, for example because the server does not answer or refuses the root. The crawl already fell back to the Node crawler with a warning, and watch mode then failed with `Failed to start watch mode.` It now falls back to the other watcher too. ([#17011](https://github.com/jestjs/jest/pull/17011))
- `[jest-haste-map]` Stop reporting a duplicate manual mock when each mock sits next to the module it mocks, since both are found by path and neither should be deleted. `haste.throwOnModuleCollision` no longer throws for these either ([#16241](https://github.com/jestjs/jest/pull/16241))
- `[jest-haste-map]` Track the files inside a directory that is created, moved, renamed, replaced or deleted in watch mode without watchman, instead of missing them until Jest restarts ([#16717](https://github.com/jestjs/jest/pull/16717))
- `[jest-jasmine2, jest-runtime]` Fix the test globals imported from `@jest/globals` being `undefined` with `jest-jasmine2` and custom test runners when a `setupFiles` module also imports from `@jest/globals`. With `jest-jasmine2`, these imports now keep the original globals if a `setupFilesAfterEnv` file replaces one, as with `jest-circus` ([#16930](https://github.com/jestjs/jest/pull/16930))
- `[jest-jasmine2]` Skip test bodies after a failed `beforeAll` while still running cleanup, and show the hook declaration when it times out ([#16590](https://github.com/jestjs/jest/pull/16590))
- `[jest-jasmine2]` Skip the test and any remaining `beforeEach` hooks when a `beforeEach` hook fails, while still running the `afterEach` hooks, matching `jest-circus` ([#16672](https://github.com/jestjs/jest/pull/16672))
- `[jest-jasmine2]` Stop failed test files from staying in memory with `--runInBand` ([#16741](https://github.com/jestjs/jest/pull/16741))
- `[jest-matcher-utils]` Copy plain objects faster before a diff, and track the visited objects in a `Set`. The time is no longer quadratic, so the message of a failed `toEqual` for two arrays of 200 nested objects takes 3.7 ms instead of 5.5 ms, and for 16,000 objects 60 ms instead of 144 ms ([#16855](https://github.com/jestjs/jest/pull/16855))
- `[jest-matcher-utils]` Print a diff instead of throwing when an asymmetric matcher reads private fields of the received object ([#16512](https://github.com/jestjs/jest/pull/16512))
- `[jest-matcher-utils]` Print the difference when a failing assertion compares objects such as `ArrayBuffer`, `DataView` or generators, instead of throwing a `TypeError` ([#16551](https://github.com/jestjs/jest/pull/16551))
- `[jest-message-util]` Avoid a slow regular expression when formatting stack frames that contain a carriage return ([#16677](https://github.com/jestjs/jest/pull/16677))
- `[jest-message-util]` Do not print a code frame for a stack frame in a `.wasm` file, whose content is binary ([#16719](https://github.com/jestjs/jest/pull/16719))
- `[jest-message-util]` Format errors faster. The code frame no longer highlights the lines below it, so an error on line 300 of a test file of 2,500 lines takes 0.7 ms to format instead of 5.3 ms. The `testMatch` globs are compiled once instead of for each line of a stack, and most lines skip the check for Node.js internals, so an error without a code frame takes 0.02 ms instead of 0.07 ms ([#16856](https://github.com/jestjs/jest/pull/16856))
- `[jest-message-util]` Match stack trace lines against Node internals with one regular expression instead of 72, which makes `console` output and failure messages faster to format ([#16764](https://github.com/jestjs/jest/pull/16764))
- `[jest-mock]` Add construct signature to `MockedClass` ([#16189](https://github.com/jestjs/jest/pull/16189))
- `[jest-mock]` Avoid a stack overflow when spying on `WeakMap.prototype.get` with `jest-mock`. ([#16917](https://github.com/jestjs/jest/pull/16917))
- `[jest-mock]` Don't bring fake timers back when a spy on them is restored after `jest.useRealTimers` ([#16849](https://github.com/jestjs/jest/pull/16849))
- `[jest-mock]` Fix endless recursion when `jest-mock` is used outside of Jest and a spy on `WeakMap.prototype.set` is called after `mockClear()` ([#16805](https://github.com/jestjs/jest/pull/16805))
- `[jest-mock]` Keep a newer spy or replaced property when an old one is restored again ([#16848](https://github.com/jestjs/jest/pull/16848))
- `[jest-mock]` Preserve `bigint` values in automatic mocks and mocks created with `jest.createMockFromModule()` ([#16842](https://github.com/jestjs/jest/pull/16842))
- `[jest-mock]` Preserve `whenCalledWith` branches and restore the correct fallback when `withImplementation` callbacks finish, including nested and overlapping calls ([#16750](https://github.com/jestjs/jest/pull/16750))
- `[jest-mock]` Prevent failed `jest.spyOn()` and `jest.replaceProperty()` calls from throwing again or overwriting later changes during `jest.restoreAllMocks()` ([#16779](https://github.com/jestjs/jest/pull/16779))
- `[jest-mock]` Release a spy when `mockRestore` is called, so that `restoreAllMocks` does not overwrite a value assigned after it ([#16757](https://github.com/jestjs/jest/pull/16757))
- `[jest-mock]` Restore `withImplementation(...)` after sync throws and async rejections ([#16219](https://github.com/jestjs/jest/pull/16219))
- `[jest-mock]` Restore getter and setter spies independently when both accessors of the same property are spied on ([#16735](https://github.com/jestjs/jest/pull/16735))
- `[jest-mock]` Skip accessor properties when clearing mocks on the global at teardown, so a test file that never reads a lazy global whose getter calls `require()` no longer fails ([#16586](https://github.com/jestjs/jest/pull/16586))
- `[jest-mock]` Treat numeric keys and their string equivalents as the same property when restoring spies and replaced properties ([#16915](https://github.com/jestjs/jest/pull/16915))
- `[jest-mock]` Use less memory for each mock function, especially ones that are never called ([#16805](https://github.com/jestjs/jest/pull/16805))
- `[jest-resolve-dependencies]` Do not resolve the dependencies of every file in a project that contains none of the changed files ([#16801](https://github.com/jestjs/jest/pull/16801))
- `[jest-resolve, jest-runtime]` Apply `moduleNameMapper` once to a CommonJS file that an ES module imports, also when Jest looks for its mocks, and do not apply it to an empty module name, which made `automock` fail with patterns such as `^(.*)$` ([#16811](https://github.com/jestjs/jest/pull/16811))
- `[jest-resolve, jest-runtime]` Stop serializing `extensionsToTreatAsEsm` on every module format check, and stop copying the whole map of transformed sources on every `resetModules()` when collecting V8 coverage ([#16711](https://github.com/jestjs/jest/pull/16711))
- `[jest-resolve]` Bump `unrs-resolver` to 1.13.0, which locates its native binding at runtime instead of through a `postinstall` script, so installing Jest no longer reports a blocked build script on npm 12 ([#16527](https://github.com/jestjs/jest/pull/16527))
- `[jest-resolve]` Cache the modules that `moduleNameMapper` resolves to, instead of resolving them again for every test file ([#16736](https://github.com/jestjs/jest/pull/16736))
- `[jest-resolve]` Include Node's global folders at the end of `require.resolve.paths()` again; they had been missing since 30.5.0 ([#16493](https://github.com/jestjs/jest/pull/16493))
- `[jest-resolve]` Load a package without a `package.json` by its syntax, as Node does. The `"type"` of the project no longer applies to it, so CommonJS packages load in a project with `"type": "module"`, and ES modules in one with `"type": "commonjs"` ([#16885](https://github.com/jestjs/jest/pull/16885))
- `[jest-runner, jest-runtime]` Keep the source of Jest's own modules for the life of the worker instead of reading it again in every test file, stop holding every module's source as both a buffer and a string, and stop reading the test file a second time ([#16707](https://github.com/jestjs/jest/pull/16707))
- `[jest-runner]` Fail the run if a reporter throws in `onTestResult` while tests run in workers, instead of dropping the error and the remaining test files ([#17066](https://github.com/jestjs/jest/pull/17066))
- `[jest-runner]` Keep the `message`, `stack`, `cause`, `errors` and own properties of the errors in `failureDetails` when tests run in workers ([#16777](https://github.com/jestjs/jest/pull/16777))
- `[jest-runner]` Report the error instead of looping forever when a test file throws an error with a cyclic `cause` chain while it loads ([#16792](https://github.com/jestjs/jest/pull/16792))
- `[jest-runner]` Start no more test workers than there are test files to run ([#16802](https://github.com/jestjs/jest/pull/16802))
- `[jest-runner]` Stop the run if a reporter throws in `onTestResult` while tests run in band, instead of reporting the error as a failure of the next test file ([#17107](https://github.com/jestjs/jest/pull/17107))
- `[jest-runner]` Tear down the test environment when a file in `setupFiles` throws, so that Jest can exit ([#16786](https://github.com/jestjs/jest/pull/16786))
- `[jest-runtime]` Allow a CommonJS module to `require()` an ES module that the same graph also imports. ([#16976](https://github.com/jestjs/jest/pull/16976))
- `[jest-runtime]` Check a CommonJS file without a `type` in its `package.json` for ESM syntax once per ESM graph, instead of once for each `import` of it ([#16763](https://github.com/jestjs/jest/pull/16763))
- `[jest-runtime]` Collect V8 coverage faster in tests that load many files, when `collectCoverageFrom` isn't set ([#16803](https://github.com/jestjs/jest/pull/16803))
- `[jest-runtime]` Compile Jest's own modules once per worker instead of once per test file when Node runs with `--experimental-vm-modules` ([#16816](https://github.com/jestjs/jest/pull/16816))
- `[jest-runtime]` Copy Babel coverage faster after each test file ([#16821](https://github.com/jestjs/jest/pull/16821))
- `[jest-runtime]` Copy the coverage collected in each test file with `structuredClone` instead of a deep copy in JS ([#16506](https://github.com/jestjs/jest/pull/16506))
- `[jest-runtime]` Detect whether a `.js` file without a `type` in its `package.json` is CommonJS or an ES module the same way Node does, for test and setup files too ([#16776](https://github.com/jestjs/jest/pull/16776))
- `[jest-runtime]` Exclude sibling directories from V8 coverage by default and honor `collectCoverageFrom` patterns that match files outside the root ([#16734](https://github.com/jestjs/jest/pull/16734))
- `[jest-runtime]` Inside `jest.isolateModules` and `jest.isolateModulesAsync`, reuse the manual mock of a node module that was already loaded outside the block, as for mocks registered with `jest.mock()`, instead of evaluating the mock file again. This covers manual mocks that are ES modules (`__mocks__/pkg.mjs`) required on Node 24.9+ ([#16778](https://github.com/jestjs/jest/pull/16778))
- `[jest-runtime]` Leave code that runs outside the test sandbox, such as in a custom test environment, out of V8 coverage ([#17018](https://github.com/jestjs/jest/pull/17018))
- `[jest-runtime]` Link and evaluate the modules that a WebAssembly module imports as part of the importing graph. A module that only a `.wasm` file imported failed with `ERR_VM_MODULE_STATUS`, and one that was also imported later could be read before it had run ([#16719](https://github.com/jestjs/jest/pull/16719))
- `[jest-runtime]` Mention `--experimental-vm-modules` in the `ERR_REQUIRE_ESM` error message, so users on Node v24.9+ know the flag is required to `require()` ES modules ([#16573](https://github.com/jestjs/jest/pull/16573))
- `[jest-runtime]` On Node 24.9+, run the CJS dependencies of an ESM graph without top-level await in the order Node runs them, where they ran in reverse discovery order ([#16720](https://github.com/jestjs/jest/pull/16720))
- `[jest-runtime]` perf: Compile an ES module that can't be `require`d once per worker instead of once per test file ([#16783](https://github.com/jestjs/jest/pull/16783))
- `[jest-runtime]` Release `module.children` when a test file is torn down, so that one module that is still reachable afterwards no longer keeps every module the file loaded in memory ([#16705](https://github.com/jestjs/jest/pull/16705))
- `[jest-runtime]` Remove support for the `assert` form of import attributes, the async evaluation path for synthetic modules, and the check for `process.getBuiltinModule` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[jest-runtime]` Report `ERR_REQUIRE_ESM` for the right file when `require()` meets a file with ESM syntax that it cannot load ([#16810](https://github.com/jestjs/jest/pull/16810))
- `[jest-runtime]` Resolve modules from the given directory when `module.createRequire()` receives a path or file URL ending in a directory separator ([#16932](https://github.com/jestjs/jest/pull/16932))
- `[jest-runtime]` Resolve Node.js built-ins with `require.resolve(name, {paths: []})` even when there are no directories to search ([#16781](https://github.com/jestjs/jest/pull/16781))
- `[jest-runtime]` Share the `jest` object's methods that do not depend on the module between all modules of a test file, which saves about 1.2 KB of memory per loaded CommonJS module ([#16709](https://github.com/jestjs/jest/pull/16709))
- `[jest-runtime]` Stop `module.parent` from keeping a finished test environment in memory on Node 27 and newer. `module.parent` now also keeps its value after `jest.resetModules()`, as it does in Node when a module is removed from `require.cache` ([#16748](https://github.com/jestjs/jest/pull/16748))
- `[jest-runtime]` Stop re-reading every required module's source from disk in each test file before asking the transformer, which already holds the result for the worker ([#16477](https://github.com/jestjs/jest/pull/16477))
- `[jest-runtime]` Stop running every `moduleNameMapper` pattern on each `require()` of a module that is already loaded ([#16708](https://github.com/jestjs/jest/pull/16708))
- `[jest-runtime]` Throw `ERR_REQUIRE_ASYNC_MODULE` from `require()` of an ES module with top-level `await` that an `import()` has loaded before, as Node does. The call returned the module, and its exports were unreadable while the `await` was pending ([#16752](https://github.com/jestjs/jest/pull/16752))
- `[jest-runtime]` Without `--experimental-vm-modules`, give the "Must use import" error only for a file that parses as an ES module, and also for top-level `await` inside an expression ([#16812](https://github.com/jestjs/jest/pull/16812))
- `[jest-snapshot]` `toThrowErrorMatchingSnapshot` and `toThrowErrorMatchingInlineSnapshot` accept a thrown string or other primitive instead of failing with a `TypeError`, or with "did not throw" for `undefined` ([#17078](https://github.com/jestjs/jest/pull/17078))
- `[jest-snapshot]` Find the snapshots of skipped and failed tests faster in files with many snapshots ([#16815](https://github.com/jestjs/jest/pull/16815))
- `[jest-snapshot]` Fix `toMatchSnapshot` and `toMatchInlineSnapshot` throwing an error when the property matchers have `expect.objectContaining`, `expect.not.objectContaining` or a custom matcher for an object in an array. Snapshots can change if a custom serializer handled such an object, because it now gets the matcher instead of a mix of the two ([#17024](https://github.com/jestjs/jest/pull/17024))
- `[jest-snapshot]` Load the right `snapshotResolver` when two configs in one process have the same `id` but different resolvers. Before, the second run could report valid snapshot files as obsolete, and delete them with `--updateSnapshot` ([#17068](https://github.com/jestjs/jest/pull/17068))
- `[jest-snapshot]` Print `Cause: [Circular cause]` instead of looping forever when the error passed to `toThrowErrorMatchingSnapshot` or `toThrowErrorMatchingInlineSnapshot` has a cyclic `cause` chain ([#16429](https://github.com/jestjs/jest/pull/16429))
- `[jest-snapshot]` Stop reporting unchanged lines as changed in snapshot diffs when their leading spaces are content, for example in a multiline error message or in the output of a custom serializer, and show removed leading spaces as a change ([#17001](https://github.com/jestjs/jest/pull/17001))
- `[jest-snapshot]` Stop writing a snapshot file on every run because it has an obsolete snapshot or a snapshot used by `test.failing` ([#16758](https://github.com/jestjs/jest/pull/16758))
- `[jest-snapshot]` Update `synckit` to v0.12 ([#16629](https://github.com/jestjs/jest/pull/16629))
- `[jest-util]` Call the getters and setters of soft-deleted properties with the right `this`, so `globalsCleanup: 'soft'` no longer breaks accessors that read or write other properties of their object ([#16550](https://github.com/jestjs/jest/pull/16550))
- `[jest-util]` Give each test file's `process` its own `exitCode`, so a test setting `process.exitCode` no longer changes Jest's exit code when tests run in band on Node 20+ ([#16610](https://github.com/jestjs/jest/pull/16610))
- `[jest-util]` Keep the `stack` of errors in `failureDetails`, and stop failed test files from staying in memory with `--runInBand` ([#16738](https://github.com/jestjs/jest/pull/16738))
- `[jest-util]` Let tests on Windows delete symbol properties from `process.env` ([#16679](https://github.com/jestjs/jest/pull/16679))
- `[jest-util]` Make `deepCyclicCopy` about four times faster on plain objects, and capture the stack of an `ErrorWithStack` once instead of twice. Both run for every test, so files with many tests finish sooner ([#16713](https://github.com/jestjs/jest/pull/16713))
- `[jest-util]` Remove code for Node.js versions that Jest no longer supports ([#16881](https://github.com/jestjs/jest/pull/16881))
- `[jest-util]` Remove the Node.js 12 fallback for setting `Symbol.toStringTag` on the sandboxed `process` ([#16628](https://github.com/jestjs/jest/pull/16628))
- `[jest-util]` Skip values whose properties are all protected during globals cleanup, so a large array on `globalThis` no longer makes the teardown of a test file take quadratic time. With `'on'`, delete all elements of an array at once. With `'soft'`, leave arrays as they are, without a warning ([#16691](https://github.com/jestjs/jest/pull/16691))
- `[jest-util]` Stop `globalsCleanup: 'soft'` from overflowing the stack on a write to a soft-deleted data property, and keep a write through a derived object on that object ([#16550](https://github.com/jestjs/jest/pull/16550))
- `[jest-validate]` Print the `comment` option in the error for a `maxWorkers` value of the wrong type ([#16901](https://github.com/jestjs/jest/pull/16901))
- `[jest-worker]` Don't wait for a worker restarted by `workerIdleMemoryLimit` to start when ending it, so the run no longer ends with a force exit warning ([#16581](https://github.com/jestjs/jest/pull/16581))
- `[jest-worker]` Fail the call when the child process cannot send its result, instead of crashing the child or leaving the call pending ([#16481](https://github.com/jestjs/jest/pull/16481))
- `[jest-worker]` Keep the value of `FORCE_COLOR` in child processes instead of replacing it with `1` ([#16893](https://github.com/jestjs/jest/pull/16893))
- `[jest-worker]` Preserve functions crossing the worker boundary as string references (e.g. `[Function foo]`) instead of dropping them silently, so values such as a failed matcher's `actual` and `expected` survive a run with `workerThreads: true` ([#16445](https://github.com/jestjs/jest/pull/16445))
- `[jest-worker]` Reject a call whose arguments cannot be sent to the worker, and give the worker its next call, instead of hanging or ending the process with an uncaught exception. For example, a run with `workerThreads` and a function in the options of a reporter could hang ([#17067](https://github.com/jestjs/jest/pull/17067))
- `[jest-worker]` Scan each chunk of a child process's stderr once for out of memory errors, instead of rescanning all of its output for every chunk ([#16766](https://github.com/jestjs/jest/pull/16766))
- `[jest-worker]` Serialize the extra properties of worker errors, so a worker throwing an error carrying a function no longer crashes the run with an uncaught `DataCloneError` ([#16445](https://github.com/jestjs/jest/pull/16445))
- `[jest-worker]` Stop delaying the exit of the parent process by 500 ms after a worker restarts because of `idleMemoryLimit` ([#16754](https://github.com/jestjs/jest/pull/16754))
- `[jest-worker]` Stop running a task twice when a worker restarts because of `idleMemoryLimit`, or when the previous task of a worker thread ran out of retries. A restart because of `idleMemoryLimit` no longer counts towards the `maxRetries` of the next task ([#16754](https://github.com/jestjs/jest/pull/16754))
- `[pretty-format]` Look up the global `window` once per `format` call instead of once per printed object ([#16765](https://github.com/jestjs/jest/pull/16765))
- `[pretty-format]` Skip escaping strings that contain no quotes or backslashes ([#16765](https://github.com/jestjs/jest/pull/16765))
- `[pretty-format]` Skip the built-in plugins when printing primitives, property names, and plain objects and arrays, which they never match. Printing a large GeoJSON object with all built-in plugins takes 4.4 ms instead of 13.7 ms, and printing 3,000 small objects without a prototype takes 1.7 ms instead of 4.5 ms ([#16819](https://github.com/jestjs/jest/pull/16819))
- `[pretty-format]` Stop the `DOMElement` plugin from throwing and catching a `TypeError` for every `null` or `undefined` value it tests, which made printing objects with many `null` fields slow ([#16531](https://github.com/jestjs/jest/pull/16531))

## 30.5.2

### Features

- `[@jest/transform]` Strip TypeScript types with Node when no transformer claims a `.ts`, `.mts` or `.cts` file ([#16421](https://github.com/jestjs/jest/pull/16421))

### Fixes

- `[jest-core, jest-haste-map, jest-transform]` Keep `require('../package.json')` external when bundling, so `jest --version` and the transform and haste-map cache keys report the released version instead of the previous one ([#16422](https://github.com/jestjs/jest/pull/16422))
- `[jest-each]` Escape a table row's keys before building the `$variable` interpolation `RegExp`, so a column name such as `count(*)` no longer fails the whole table with `Invalid regular expression`, and a `.` or `|` in a column name is matched literally ([#16345](https://github.com/jestjs/jest/pull/16345))
- `[@jest/source-map]` Resolve absolute Windows paths in a source map's `sources` and `sourceRoot` again, instead of appending them to the transformed file's directory ([#16439](https://github.com/jestjs/jest/pull/16439))

## 30.5.1

### Fixes

- `[jest-config]` Don't warn about global-only options in the config that supplies the global config - the root config a project resolves to, or the first entry of `--projects` when no root config is passed ([#16411](https://github.com/jestjs/jest/pull/16411))
- `[jest-config, jest-types]` Stop accepting `reporters`, `coverageReporters`, `workerIdleMemoryLimit`, `cwd` and `runnerOptions` in a project config - they were silently ignored, and now warn like the other global-only options ([#16411](https://github.com/jestjs/jest/pull/16411))
- `[jest-config, jest-validate]` Warn about `maxWorkers` and `coverageThreshold` in a project config instead of dropping them without a word ([#16411](https://github.com/jestjs/jest/pull/16411))
- `[jest-resolve]` Match `moduleNameMapper` patterns against the specifier as written again (reverting [#16390](https://github.com/jestjs/jest/pull/16390)) ([#16417](https://github.com/jestjs/jest/pull/16417))
- `[jest-runtime]` Resolve package `imports` specifiers like `#dep` under ESM again ([#16413](https://github.com/jestjs/jest/pull/16413))

### Chore & Maintenance

- `[jest-util]` Name the `testEnvironmentOptions.globalsCleanup` option and link the docs from the `JEST-01` deprecation warning, and document the option's modes ([#16404](https://github.com/jestjs/jest/pull/16404))

## 30.5.0

### Features

- `[@jest/expect-utils, jest-mock]` Add `mockFn.whenCalledWith(...args)` for configuring return values per argument list, with first-class asymmetric-matcher support ([#16053](https://github.com/jestjs/jest/pull/16053))
- `[@jest/expect-utils]` Export `AsymmetricMatcher` and `FunctionParameters` types (previously private to `expect`) ([#16053](https://github.com/jestjs/jest/pull/16053))
- `[jest-circus, jest-core, jest-jasmine2, jest-test-result, jest-types]` `--collectTests` now expands `test.each`/`describe.each` cases and reports per-status counts (skipped/todo via the new `wouldRun` flag for selected tests) plus a summary line that match a real run, including under `--testNamePattern` and `.only`/`fdescribe` focus on both the circus and jasmine2 runners ([#16259](https://github.com/jestjs/jest/pull/16259))
- `[jest-circus, jest-environment, jest-runtime, jest-types]` Add describe-level retries via `jest.retryTimes(..., {entireDescribe: true})` ([#16322](https://github.com/jestjs/jest/pull/16322))
- `[jest-circus, jest-message-util, jest-reporters, jest-types]` Add `retryMessages` to `AssertionResult` and export `formatErrorStack`, so the retry log renders nested `cause` and `AggregateError` sections with code frames instead of serialized `[cause]:`/`[errors]:` markers ([#16316](https://github.com/jestjs/jest/pull/16316))
- `[jest-circus, jest-types]` Add `unhandledErrorsDetailed` to `Circus.RunResult`, so an unhandled rejection reports its `cause` chain and `AggregateError` entries with code frames instead of a pre-serialized stack ([#16316](https://github.com/jestjs/jest/pull/16316))
- `[jest-haste-map]` Replace `NodeWatcher` and `FSEventsWatcher` with `@parcel/watcher` for the non-watchman watch path ([#16188](https://github.com/jestjs/jest/pull/16188))
- `[jest-resolve]` Bump `unrs-resolver` to 1.12.1, remove `jest-pnp-resolver` and unnecessary checks ([#15721](https://github.com/jestjs/jest/pull/15721))
- `[jest-resolve]` Honor Node's `--preserve-symlinks` / `NODE_PRESERVE_SYMLINKS` in the default resolver by passing `symlinks: false` to `unrs-resolver` ([#16260](https://github.com/jestjs/jest/pull/16260))
- `[jest-runtime]` Apply automocking and manual `__mocks__` files to synchronously evaluable ESM graphs on Node 24.9+ - static imports, dynamic `import()` and `require()` of an ESM file now generate an automock from the real module's namespace instead of failing with "Attempting to import a mock without a factory". Graphs that need async evaluation (top-level await) or an async-only resolver or transformer still throw ([#16391](https://github.com/jestjs/jest/pull/16391))
- `[jest-runtime]` Route `process.getBuiltinModule` through the sandbox, so it returns the sandbox `process` and the hooked `node:module` instead of the host's ([#16391](https://github.com/jestjs/jest/pull/16391))
- `[jest-runtime]` Throw an actionable error from `module.register()` and `module.registerHooks()` inside a test - the hooks attached to the loader running Jest itself, never saw the sandboxed requires they were meant for, and stayed registered for every later test file in the worker ([#16391](https://github.com/jestjs/jest/pull/16391))
- `[jest-runtime]` Surface resolution and import-attribute errors in an ESM graph before executing any of its CJS dependencies on Node 24.9+, matching Node's run-nothing-on-a-broken-graph behavior; the legacy loader on older versions keeps its linking-time execution order ([#16391](https://github.com/jestjs/jest/pull/16391))
- `[jest-runtime]` Throw `ERR_SOURCE_PHASE_NOT_DEFINED` with an actionable message for `import source` and `import.source()`, instead of failing at instantiation with V8's bare "Source phase import object is not defined" ([#16391](https://github.com/jestjs/jest/pull/16391))
- `[jest-runtime]` Emit the JSON-without-import-attribute deprecation warning once per test file instead of once per worker, so it is no longer silently swallowed for every file after the first ([#16391](https://github.com/jestjs/jest/pull/16391))
- `[jest-runtime]` Set `import.meta.main` to `true` in the test file and `false` in every module it loads, matching Node 24+ ([#16367](https://github.com/jestjs/jest/pull/16367))
- `[jest-runtime]` Resolve the `module-sync` export condition, so a package that exposes its ESM entry point for `require()` loads the same file Node would ([#16336](https://github.com/jestjs/jest/pull/16336))
- `[jest-snapshot]` Add external snapshot paths to custom reporter failure details ([#16374](https://github.com/jestjs/jest/pull/16374))

### Fixes

- `[jest-console, jest-reporters]` `CustomConsole` now buffers console output so `TestResult.console` is populated for reporters when `verbose` is enabled, while `GitHubActionsReporter` avoids replaying buffered output in verbose mode ([#16155](https://github.com/jestjs/jest/pull/16155))
- `[expect, jest-message-util, jest-pattern, jest-regex-util, jest-util]` Revert `node:` protocol imports to restore webpack/browser-bundle compatibility ([#16167](https://github.com/jestjs/jest/pull/16167))
- `[expect]` Widen `toMatchObject` and `objectContaining` parameter type from `Record<string, unknown>` to `object` so class instances are accepted ([#16196](https://github.com/jestjs/jest/pull/16196))
- `[jest-circus]` Call a generator test body with the shared test context, so `this` matches what a regular test function receives ([#16347](https://github.com/jestjs/jest/pull/16347))
- `[jest-circus]` Capture the error listeners of the parent process instead of the in-sandbox `process`, so listeners registered before the test file survive teardown and sandbox listeners no longer leak onto the parent ([#16347](https://github.com/jestjs/jest/pull/16347))
- `[jest-circus]` Clear `currentlyRunningTest` after skipped and todo tests ([#16342](https://github.com/jestjs/jest/pull/16342))
- `[jest-circus]` Prevent late `done()` callbacks from affecting later test or hook invocations ([#16343](https://github.com/jestjs/jest/pull/16343))
- `[jest-circus, jest-jasmine2]` Honor `--expand` when formatting `node:assert` failures, instead of always collapsing the diff ([#16347](https://github.com/jestjs/jest/pull/16347))
- `[jest-circus, jest-jasmine2, jest-message-util]` Serialize the inner errors of an `AggregateError` into `failureMessages`, `retryReasons` and `unhandledErrors`, so `--json` output and reporter annotations include them ([#16316](https://github.com/jestjs/jest/pull/16316))
- `[jest-circus, jest-snapshot]` Keep snapshot state and counts correct when a test retries ([#16344](https://github.com/jestjs/jest/pull/16344))
- `[@jest/create-cache-key-function]` Include the caller support flags in the generated key, so a transformer that emits ESM or CJS based on them no longer shares one cache entry between the two ([#16331](https://github.com/jestjs/jest/pull/16331))
- `[@jest/create-cache-key-function]` Include the stringified project config in the generated key, so editing a transformer's own settings invalidates what it cached ([#16331](https://github.com/jestjs/jest/pull/16331))
- `[@jest/transform]` Include the caller support flags in a transform's cache key, so a file transformed both as ESM and as CJS no longer serves one shape's output for the other ([#16331](https://github.com/jestjs/jest/pull/16331))
- `[jest-config]` Add missing `findRelatedTests`, `outputFile`, and `replname` entries to `ValidConfig` so they no longer trigger spurious "Unknown option" warnings ([#16224](https://github.com/jestjs/jest/pull/16224))
- `[jest-config]` Use `--config` for the global config when multiple `--projects` are specified ([#16273](https://github.com/jestjs/jest/pull/16273))
- `[jest-core]` Serialize `bigint` values in `--json` and `--outputFile` output as their literal form (`4n`), instead of failing the run with `TypeError: Do not know how to serialize a BigInt` ([#16338](https://github.com/jestjs/jest/pull/16338))
- `[jest-core]` Do not report a `CustomGC` async resource (used by N-API addons such as napi-rs for per-isolate GC bookkeeping) as an open handle, since it is `napi_unref`'d by the addon and can never keep the event loop alive ([#16379](https://github.com/jestjs/jest/pull/16379))
- `[jest-each]` Keep a `$&`, `` $` ``, `$'` or `$$` inside a `%p` param value out of the replacement, so the title shows the value instead of the text around it ([#16338](https://github.com/jestjs/jest/pull/16338))
- `[jest-each]` Interpolate a `bigint` into a `%j` title as its literal form (`"4n"`) at any depth, instead of throwing `TypeError: Do not know how to serialize a BigInt` while collecting the tests ([#16338](https://github.com/jestjs/jest/pull/16338))
- `[jest-environment, jest-runtime]` Bind `sandboxInjectedGlobals` to the right values when `injectGlobals` is `false`, instead of shifting every one of them by a position ([#16377](https://github.com/jestjs/jest/pull/16377))
- `[jest-environment-node, jest-util]` Only warn about a conflicting `globalsCleanup` mode when one was explicitly configured, and follow the mode that is actually in effect ([#16323](https://github.com/jestjs/jest/pull/16323))
- `[jest-environment-node, jest-util]` Stop resolving lazy globals when setting up an environment, so Node 26's builtin module globals are no longer loaded (and no longer emit their deprecation warnings) for every test file ([#16324](https://github.com/jestjs/jest/pull/16324))
- `[jest-haste-map]` Keep watch mode alive when an outside process briefly makes a file unreadable on Windows, instead of tearing the watcher down on `EPERM` ([#16295](https://github.com/jestjs/jest/pull/16295))
- `[jest-haste-map]` Keep indexing when an outside process holds a file open on Windows, instead of failing the whole crawl on `EPERM` ([#16358](https://github.com/jestjs/jest/pull/16358))
- `[jest-haste-map]` Keep a duplicated manual mock resolving when the file it pointed at is deleted in watch mode ([#16360](https://github.com/jestjs/jest/pull/16360))
- `[jest-haste-map]` Shut the worker farm down when a duplicate manual mock aborts the build under `throwOnModuleCollision` ([#16354](https://github.com/jestjs/jest/pull/16354))
- `[jest-haste-map]` Attach the watchman client's `error` listener before the first command, so a watchman failure falls back to the node crawler instead of crashing on an unhandled `error` event, and always end the client ([#16355](https://github.com/jestjs/jest/pull/16355))
- `[jest-haste-map]` Stop delivering watch events after `WatchmanWatcher` is closed, and route its warnings through the configured console ([#16355](https://github.com/jestjs/jest/pull/16355))
- `[jest-haste-map]` Restore the nested `duplicates` index correctly in `ModuleMap.fromJSON`, so a haste collision reported inside a test worker raises `DuplicateHasteCandidatesError` instead of a `TypeError` ([#16353](https://github.com/jestjs/jest/pull/16353))
- `[jest-haste-map]` Match watched files on a full extension, so `moduleFileExtensions: ['js']` no longer accepts `foo.mjs` ([#16352](https://github.com/jestjs/jest/pull/16352))
- `[jest-haste-map]` Delimit the fields that make up the haste map cache key, so two different option sets cannot hash to the same cache file ([#16352](https://github.com/jestjs/jest/pull/16352))
- `[jest-message-util]` Print the inner errors of an `AggregateError` thrown inside a test ([#16316](https://github.com/jestjs/jest/pull/16316))
- `[jest-message-util]` Indent nested `cause` and `AggregateError` sections of a test failure by one level per depth, so the nesting is legible instead of rendering flat ([#16316](https://github.com/jestjs/jest/pull/16316))
- `[jest-message-util]` Color stack traces line by line so blank lines stay blank ([#16316](https://github.com/jestjs/jest/pull/16316))
- `[jest-message-util]` Detect Jest's own frames without assuming the checkout directory's name, and cover `@jest/*` packages, so stack traces and code frames point at user code ([#16326](https://github.com/jestjs/jest/pull/16326))
- `[jest-mock]` `mockResolvedValue` / `mockRejectedValue` now see all overload return types, so a Promise-returning overload survives even when a later overload returns a non-Promise (e.g. `pg.Client['end']`) ([#16237](https://github.com/jestjs/jest/pull/16237))
- `[@jest-environment/jsdom-abstract]` Make `@types/jsdom` a peer dependency ([#16166](https://github.com/jestjs/jest/pull/16166))
- `[jest-mock]` Remove the leftover own accessor descriptor when restoring a `spyOn` of an inherited getter or setter, so the instance keeps reflecting the prototype ([#16226](https://github.com/jestjs/jest/pull/16226))
- `[jest-resolve]` Include `extensionsToTreatAsEsm` in the `shouldLoadAsEsm` cache key, so projects with different extension lists don't read each other's answers ([#16369](https://github.com/jestjs/jest/pull/16369))
- `[jest-resolve]` Make `getModuleIDAsync` build and cache `data:` URI module IDs the same way as `getModuleID` ([#16370](https://github.com/jestjs/jest/pull/16370))
- `[jest-resolve]` Keep the `node:` prefix when resolving a core module asynchronously, so a builtin that only exists prefixed (`node:sea`, `node:sqlite`, `node:test`, `node:test/reporters`) resolves instead of failing as a missing bare package ([#16388](https://github.com/jestjs/jest/pull/16388))
- `[jest-resolve]` Look up manual mocks for `node:` protocol specifiers under the unprefixed name they are stored as ([#16388](https://github.com/jestjs/jest/pull/16388))
- `[jest-resolve]` Apply `moduleNameMapper` consistently to both spellings of core module specifiers (`fs` vs `node:fs`) ([#16390](https://github.com/jestjs/jest/pull/16390))
- `[jest-resolve]` Keep virtual and ordinary mock module IDs isolated across test files ([#16296](https://github.com/jestjs/jest/pull/16296))
- `[jest-resolve]` Guard missing `require.resolve.paths` ([#16052](https://github.com/jestjs/jest/pull/16052))
- `[jest-resolve, jest-config, jest-runner]` Support a user resolver written as an ES module ([#16332](https://github.com/jestjs/jest/pull/16332))
- `[jest-resolve, jest-runtime]` Throw the CJS parse error for ESM syntax in a `"type": "commonjs"` package or a `.cjs` file instead of loading it as ESM, matching Node ([#16368](https://github.com/jestjs/jest/pull/16368))
- `[@jest/source-map]` Keep source map sources that name a scheme, such as `webpack:///`, instead of resolving them into a path that does not exist ([#16327](https://github.com/jestjs/jest/pull/16327))
- `[@jest/source-map]` Look up `--testLocationInResults` positions at the right column, and keep a mapping to the first column instead of discarding it ([#16327](https://github.com/jestjs/jest/pull/16327))
- `[@jest/source-map]` Warn when a source map cannot be parsed, instead of silently leaving its frames untranslated ([#16327](https://github.com/jestjs/jest/pull/16327))
- `[jest-runner, @jest/source-map]` Keep a source-mapped stack for an error thrown after the test environment was torn down ([#16327](https://github.com/jestjs/jest/pull/16327))
- `[jest-runtime, @jest/source-map]` Keep source maps past teardown and past the next test file's `install`, so a stack from a file no earlier stack mentioned still points at the original source ([#16330](https://github.com/jestjs/jest/pull/16330))
- `[jest-runtime]` Report that no coverage was collected when `getAllV8CoverageInfoCopy` is called after `teardown`, instead of returning an empty result ([#16385](https://github.com/jestjs/jest/pull/16385))
- `[jest-runtime]` Cache a CJS module's parsed exports before walking its re-exports, so two modules that re-export each other no longer overflow the stack when imported from ESM ([#16363](https://github.com/jestjs/jest/pull/16363))
- `[jest-runtime]` Keep a re-exported ES module's parse failure from marking the re-exporting CommonJS file as ESM, so `module.exports = require('./dep.mjs')` loads instead of failing with `module is not defined` ([#16363](https://github.com/jestjs/jest/pull/16363))
- `[jest-runtime]` Scope module mocks instantiated inside `jest.isolateModules`/`isolateModulesAsync` to that block, so a mock first imported there no longer outlives it - matching how CommonJS mocks already behave ([#16365](https://github.com/jestjs/jest/pull/16365))
- `[jest-runtime]` Suspend module isolation while generating an automock, so loading the real module to read its shape no longer populates the isolated registry ([#16365](https://github.com/jestjs/jest/pull/16365))
- `[jest-runtime]` Check a cached ES module's status before `require()` returns it, so a module whose evaluation threw rethrows that error and one left linked by a failed sibling is evaluated instead of returning uninitialized bindings ([#16364](https://github.com/jestjs/jest/pull/16364))
- `[jest-runtime]` Report the original `ERR_REQUIRE_ASYNC_MODULE` when a `require()` of a top-level-await graph is retried, instead of a spurious "concurrent `import()`" error ([#16364](https://github.com/jestjs/jest/pull/16364))
- `[jest-runtime]` Throw the evaluation error when another caller's `import()` of the same module failed while we awaited it, instead of resolving with the errored module ([#16364](https://github.com/jestjs/jest/pull/16364))
- `[jest-runtime]` Mark the result of `require()`ing an ES module that has a default export with `__esModule: true` through a live-binding facade, and serve the same object from `require.cache`, matching Node ([#16367](https://github.com/jestjs/jest/pull/16367))
- `[jest-runtime]` Provide a CommonJS module's exports under the `'module.exports'` named export when imported from ESM, matching Node 23+ ([#16367](https://github.com/jestjs/jest/pull/16367))
- `[jest-runtime]` Give the test file itself a non-null `require.main` ([#16367](https://github.com/jestjs/jest/pull/16367))
- `[jest-runtime]` Populate `module.children` with the modules a file loads, matching Node ([#16368](https://github.com/jestjs/jest/pull/16368))
- `[jest-runtime]` Provide `import.meta.resolve` and `import.meta.jest` in `data:` URI modules, accept any-case mediatype parameters, and use Node's error codes for invalid `data:` URIs ([#16368](https://github.com/jestjs/jest/pull/16368))
- `[jest-runtime]` Key ES modules by full URL, so query and fragment suffixes create the same module instances as Node and show up in `import.meta.url` ([#16375](https://github.com/jestjs/jest/pull/16375))
- `[jest-runtime]` Share modules between overlapping graphs when a CommonJS module `require()`s an ES module mid-load, instead of evaluating shared dependencies twice ([#16375](https://github.com/jestjs/jest/pull/16375))
- `[jest-runtime]` Throw `ERR_REQUIRE_CYCLE_MODULE` like Node when a CommonJS module `require()`s an ES module that is still being loaded, instead of evaluating the module a second time ([#16366](https://github.com/jestjs/jest/pull/16366))
- `[jest-runtime]` Key builtin modules in the ESM registry by one canonical specifier ([#16341](https://github.com/jestjs/jest/pull/16341))
- `[jest-runtime]` `import.meta.resolve()` for a builtin uses its `node:` specifier ([#16341](https://github.com/jestjs/jest/pull/16341))
- `[jest-runtime]` Fall back to native ESM when a `.js` file contains ESM syntax but has no `"type":"module"` marker ([#16152](https://github.com/jestjs/jest/pull/16152))
- `[jest-runtime]` Allow `require()` of ESM-marked files on Node < 24.9 via transform fallback ([#16244](https://github.com/jestjs/jest/pull/16244))
- `[jest-runtime, @jest/transform]` Surface actionable `ERR_REQUIRE_ESM` error for files with untransformed ESM syntax instead of the generic "unexpected token" message ([#16244](https://github.com/jestjs/jest/pull/16244))
- `[jest-runtime]` Support older test environments whose `moduleMocker` does not implement `clearMocksOnScope` ([#16169](https://github.com/jestjs/jest/pull/16169))
- `[jest-runtime]` Apply `jest.unstable_mockModule` when the mocked file itself is `require()`d, not only when it is imported as a dependency ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Apply `jest.unstable_mockModule` to statically imported `data:` URIs on Node 24.9+, matching dynamic `import()` ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Run an async `jest.unstable_mockModule` factory once per module instead of twice, and fail the import instead of crashing the worker when the factory rejects ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Hide a `require(esm)` module that failed to evaluate from `require.cache`, as Node does, instead of exposing a namespace with uninitialized bindings ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Strip the byte-order mark when importing a JSON module, matching `require()` and Node ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Throw `ERR_REQUIRE_ASYNC_MODULE` when `require(esm)` runs under an async-only custom resolver, instead of silently resolving with the default resolver ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Parse imported JSON modules with the test realm's `JSON`, so their objects pass `instanceof Object` inside the test like `require()`d JSON does ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Accept every `file:` URL string in the sandboxed `module.createRequire`, including one with a `localhost` authority, as Node does ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-runtime]` Point at `{virtual: true}` when `jest.mock` or `jest.unstable_mockModule` is given a module that cannot be resolved ([#16389](https://github.com/jestjs/jest/pull/16389))
- `[jest-reporters]` Fix coverage report table formatting in CI/GitHub Actions environments where `process.stdout.columns` is undefined by falling back to the `COLUMNS` env var or `80` columns in CI, preserving existing behaviour in other non-TTY environments ([#16227](https://github.com/jestjs/jest/pull/16227))
- `[jest-runtime]` Support CJS-in-ESM exports via `"module.exports"` named exports ([#16277](https://github.com/jestjs/jest/pull/16277))
- `[jest-snapshot]` Keep a skipped or failed test's hinted snapshots, instead of reporting them obsolete ([#16348](https://github.com/jestjs/jest/pull/16348))
- `[jest-util]` Stop `globsToMatcher` reusing a cached matcher compiled with different picomatch options, and keep its `dot: true` default when `dot` is passed as `undefined` ([#16381](https://github.com/jestjs/jest/pull/16381))
- `[pretty-format]` Move the `react-is` aliases into the `@jest` scope, so they cannot be shadowed by unrelated packages published under the alias names ([#16333](https://github.com/jestjs/jest/pull/16333))

### Chore & Maintenance

- `[docs]` Document the intentional divergences from Node's module system in the ECMAScript Modules page ([#16368](https://github.com/jestjs/jest/pull/16368))
- `[docs]` Note deprecation of `react-test-renderer` in React Native tutorial and `pretty-format` README ([#16294](https://github.com/jestjs/jest/pull/16294))
- `[docs]` Use `@testing-library/react-native` in the React Native tutorial instead of the deprecated `react-test-renderer` ([#16318](https://github.com/jestjs/jest/pull/16318))
- `[babel-jest, @jest/transform]` Update `babel-plugin-istanbul` to v8 ([#16049](https://github.com/jestjs/jest/pull/16049))
- `[jest-config, @jest/reporters, jest-runtime]` Update `glob` to v13 ([#16397](https://github.com/jestjs/jest/pull/16397))
- `[jest-haste-map]` Refactor massive class into multiple files ([#16180](https://github.com/jestjs/jest/pull/16180))
- `[jest-haste-map]` Drop `walker` dependency; replace hand-rolled directory recursion in the JS crawler and watcher startup with `fdir` ([#16187](https://github.com/jestjs/jest/pull/16187))
- `[jest-haste-map]` Reuse cached metadata for files whose haste name is a known duplicate, instead of re-reading and re-parsing them on every startup ([#16351](https://github.com/jestjs/jest/pull/16351))
- `[jest-haste-map]` Cache the watchman socket path and replace the `watchman --version` probe with `get-sockname`, so warm runs spawn no watchman processes ([#16386](https://github.com/jestjs/jest/pull/16386))
- `[jest-resolve]` Store the per-directory package-type lookup in the cache it reads, so it actually memoizes ([#16369](https://github.com/jestjs/jest/pull/16369))
- `[jest-resolve, jest-runtime]` Cut repeated work on the resolution hot path: hoist the platform-extension list to construction, memoize `isCoreModule` and the options cache-key serialization, skip mapper preparation when no `moduleNameMapper` is configured, run each mapper regex once, and stop re-parsing `NODE_OPTIONS` on every default-resolver call ([#16371](https://github.com/jestjs/jest/pull/16371))
- `[jest-resolve]` Cut warm resolution cost to about a third: reuse one `unrs-resolver` factory per options shape instead of cloning per resolution, compose the factory cache key from per-array cached strings instead of serializing options, and stop constructing an `Error` for misses that `findNodeModule` swallows; add a `__benchmarks__` suite for the default resolver ([#16373](https://github.com/jestjs/jest/pull/16373))
- `[jest-runner, @jest/source-map]` Replace `source-map-support` with an implementation in `@jest/source-map` ([#16327](https://github.com/jestjs/jest/pull/16327))
- `[jest-snapshot]` Load babel, semver and synckit lazily, so requiring the package (which every test process does through `@jest/expect`) no longer loads ~200 modules that only writing inline snapshots needs ([#16387](https://github.com/jestjs/jest/pull/16387))
- `[jest-runtime]` Reduce per-require overhead: skip module ID resolution when no mock can apply, answer core modules before probing for a manual mock, share one `require.cache` proxy across modules, and cache empty files ([#16376](https://github.com/jestjs/jest/pull/16376))
- `[@jest/source-map]` Deprecate `getCallsite` in favour of `SourceMapSupport#getCallsite` ([#16327](https://github.com/jestjs/jest/pull/16327))
- `[jest-runtime]` Avoid magical `null` value in ESM loader ([#16160](https://github.com/jestjs/jest/pull/16160))

## 30.4.2

### Fixes

- `[jest-runtime]` Fix named imports from CJS modules whose `module.exports` is a function with own-property exports ([#16150](https://github.com/jestjs/jest/pull/16150))

## 30.4.1

### Features

- `[jest-config, jest-core, jest-runner, jest-schemas, jest-types]` Allow custom runner configuration options via tuple format `['runner-path', {options}]` ([#16141](https://github.com/jestjs/jest/pull/16141))

### Fixes

- `[jest-runtime]` Align CJS-from-ESM default export with Node: `module.exports` is always the ESM default, `__esModule` unwrapping is no longer applied ([#16143](https://github.com/jestjs/jest/pull/16143))

## 30.4.0

### Features

- `[babel-jest]` Support collecting coverage from `.mts`, `.cts` (and other) files ([#15994](https://github.com/jestjs/jest/pull/15994))
- `[jest-circus, jest-cli, jest-config, jest-core, jest-jasmine2, jest-types]` Add `--collect-tests` flag to discover and list tests without executing them ([#16006](https://github.com/jestjs/jest/pull/16006))
- `[jest-config, jest-runner, jest-worker]` Add `workerGracefulExitTimeout` config option to control how long workers are given to exit before being force-killed ([#15984](https://github.com/jestjs/jest/pull/15984))
- `[jest-config]` Add support for `jest.config.mts` as a valid configuration file ([#16005](https://github.com/jestjs/jest/pull/16005))
- `[jest-config, jest-core, jest-reporters, jest-runner]` `verbose` and `silent` can now be set per-project; the project-level value overrides the global value for that project's tests ([#16133](https://github.com/jestjs/jest/pull/16133))
- `[@jest/fake-timers]` Accept `Temporal.Duration` in `jest.advanceTimersByTime()` and `jest.advanceTimersByTimeAsync()` ([#16128](https://github.com/jestjs/jest/pull/16128))
- `[@jest/fake-timers]` Accept `Temporal.Instant` and `Temporal.ZonedDateTime` in `jest.setSystemTime()` and `useFakeTimers({now})` ([#16128](https://github.com/jestjs/jest/pull/16128))
- `[@jest/fake-timers]` Support faking `Temporal.Now.*` ([#16131](https://github.com/jestjs/jest/pull/16131))
- `[jest-mock]` Add `clearMocksOnScope(scope)` on `ModuleMocker` for clearing every mock function exposed on a scope object ([#16088](https://github.com/jestjs/jest/pull/16088))
- `[jest-resolve]` Add `canResolveSync()` on `Resolver` so callers can detect when a user-configured resolver only exports an `async` hook ([#16064](https://github.com/jestjs/jest/pull/16064))
- `[jest-runtime]` Use synchronous `evaluate()` for ES modules without top-level `await` on Node versions that support it (v24.9+), and prefer the synchronous transform path when a sync transformer is configured ([#16062](https://github.com/jestjs/jest/pull/16062))
- `[jest-runtime]` Support `require()` of ES modules on Node v24.9+ ([#16074](https://github.com/jestjs/jest/pull/16074))
- `[jest-runtime]` Validate TC39 import attributes (`with { type: 'json' }`) on ESM imports ([#16127](https://github.com/jestjs/jest/pull/16127))
- `[@jest/transform]` Add `canTransformSync(filename)` on `ScriptTransformer` so callers can pick the sync vs async transform path ([#16062](https://github.com/jestjs/jest/pull/16062))
- `[jest-util]` Add `isError` helper ([#16076](https://github.com/jestjs/jest/pull/16076))
- `[pretty-format]` Support React 19 ([#16123](https://github.com/jestjs/jest/pull/16123))

### Fixes

- `[expect-utils]` Fix `toStrictEqual` failing on `structuredClone` results due to cross-realm constructor mismatch ([#15959](https://github.com/jestjs/jest/pull/15959))
- `[@jest/expect-utils]` Prevent `toMatchObject`/subset matching from throwing when encountering exotic iterables ([#15952](https://github.com/jestjs/jest/pull/15952))
- `[fake-timers]` Convert `Date` to milliseconds before passing to `@sinonjs/fake-timers` ([#16029](https://github.com/jestjs/jest/pull/16029))
- `[jest]` Export `GlobalConfig` and `ProjectConfig` TypeScript types ([#16132](https://github.com/jestjs/jest/pull/16132))
- `[jest-circus]` Prevent crash when `asyncError` is undefined for non-Error throws ([#16003](https://github.com/jestjs/jest/pull/16003))
- `[jest-circus, jest-jasmine2]` Include `Error.cause` in JSON `failureMessages` output ([#15967](https://github.com/jestjs/jest/pull/15967))
- `[jest-config]` Fix preset path resolution on Windows when the preset uses subpath `exports` ([#15961](https://github.com/jestjs/jest/pull/15961))
- `[jest-config]` Allow `collectCoverage` and `coverageProvider` in project config without a validation warning ([#16132](https://github.com/jestjs/jest/pull/16132))
- `[jest-config]` Project config validator now emits "is not supported in an individual project configuration" instead of "probably a typing mistake" for known global-only options ([#16132](https://github.com/jestjs/jest/pull/16132))
- `[jest-environment-node]` Fix `--localstorage-file` warning on Node 25+ ([#16086](https://github.com/jestjs/jest/pull/16086))
- `[jest-reporters]` Apply global coverage threshold to unmatched pattern files in addition to glob/path thresholds ([#16137](https://github.com/jestjs/jest/pull/16137))
- `[jest-reporters, jest-runner, jest-runtime, jest-transform]` Fix coverage report not showing correct code coverage when using `projects` config option ([#16140](https://github.com/jestjs/jest/pull/16140))
- `[jest-runtime]` Resolve `expect` and `@jest/expect` from the internal module registry so test-file imports share the same `JestAssertionError` as the global `expect` ([#16130](https://github.com/jestjs/jest/pull/16130))
- `[jest-runtime]` Improve CJS-from-ESM interop: `__esModule`/Babel default unwrap, broader named-export coverage, and shared CJS singleton across importers ([#16050](https://github.com/jestjs/jest/pull/16050))
- `[jest-runtime]` Load `.js` files with ESM syntax but no `"type":"module"` marker as native ESM ([#16050](https://github.com/jestjs/jest/pull/16050))
- `[jest-runtime]` Extend the `.js`-with-ESM-syntax fallback to `require()` on Node v24.9+ - falls back to `require(esm)` when the CJS parser rejects ESM syntax ([#16078](https://github.com/jestjs/jest/pull/16078))
- `[jest-runtime]` Fix deadlocks and double-evaluation in concurrent ESM and wasm imports ([#16050](https://github.com/jestjs/jest/pull/16050))
- `[jest-runtime]` Fix error when `require()` is called after the Jest environment has been torn down ([#15951](https://github.com/jestjs/jest/pull/15951))
- `[jest-runtime]` Fix missing error when `import()` is called after the Jest environment has been torn down ([#16080](https://github.com/jestjs/jest/pull/16080))
- `[jest-runtime]` Fix virtual `unstable_mockModule` registrations not respected in ESM ([#16081](https://github.com/jestjs/jest/pull/16081))
- `[jest-runtime]` Apply `moduleNameMapper` when resolving modules with `require.resolve()` and the `paths` option ([#16135](https://github.com/jestjs/jest/pull/16135))

### Chore & Maintenance

- `[@jest/fake-timers]` Upgrade `@sinonjs/fake-timers` ([#16139](https://github.com/jestjs/jest/pull/16139))
- `[jest-runtime]` Use synchronous `linkRequests` / `instantiate` for ESM linking on Node v24.9+ ([#16063](https://github.com/jestjs/jest/pull/16063))

## 30.3.0

### Features

- `[jest-config]` Add `defineConfig` and `mergeConfig` helpers for type-safe Jest config ([#15844](https://github.com/jestjs/jest/pull/15844))
- `[jest-fake-timers]` Add `setTimerTickMode` to configure how timers advance
- `[*]` Reduce token usage when run through LLMs ([`3f17932`](https://github.com/jestjs/jest/commit/3f17932061c0203999451e5852664093de876709))

### Fixes

- `[jest-config]` Keep CLI coverage output when using `--json` with `--outputFile` ([#15918](https://github.com/jestjs/jest/pull/15918))
- `[jest-mock]` Use `Symbol` from test environment ([#15858](https://github.com/jestjs/jest/pull/15858))
- `[jest-reporters]` Fix issue where console output not displayed for GHA reporter even with `silent: false` option ([#15864](https://github.com/jestjs/jest/pull/15864))
- `[jest-runtime]` Fix issue where user cannot utilize dynamic import despite specifying `--experimental-vm-modules` Node option ([#15842](https://github.com/jestjs/jest/pull/15842))
- `[jest-test-sequencer]` Fix issue where failed tests due to compilation errors not getting re-executed even with `--onlyFailures` CLI option ([#15851](https://github.com/jestjs/jest/pull/15851))
- `[jest-util]` Make sure `process.features.require_module` is `false` ([#15867](https://github.com/jestjs/jest/pull/15867))

### Chore & Maintenance

- `[*]` Replace remaining micromatch uses with picomatch
- `[deps]` Update to sinon/fake-timers v15
- `[docs]` Update V30 migration guide to notify users on `jest.mock()` work with case-sensitive path ([#15849](https://github.com/jestjs/jest/pull/15849))
- Updated Twitter icon to match the latest brand guidelines ([#15869](https://github.com/jestjs/jest/pull/15869))

## 30.2.0

### Chore & Maintenance

- `[*]` Update example repo for testing React Native projects ([#15832](https://github.com/jestjs/jest/pull/15832))
- `[*]` Update `jest-watch-typeahead` to v3 ([#15830](https://github.com/jestjs/jest/pull/15830))

## Features

- `[jest-environment-jsdom-abstract]` Add support for JSDOM v27 ([#15834](https://github.com/jestjs/jest/pull/15834))

### Fixes

- `[jest-matcher-utils]` Fix infinite recursion with self-referential getters in `deepCyclicCopyReplaceable` ([#15831](https://github.com/jestjs/jest/pull/15831))
- `[babel-jest]` Export the `TransformerConfig` interface ([#15820](https://github.com/jestjs/jest/pull/15820))
- `[jest-config]` Fix `jest.config.ts` with TS loader specified in docblock pragma ([#15839](https://github.com/jestjs/jest/pull/15839))

## 30.1.3

### Fixes

- Fix `unstable_mockModule` with `node:` prefixed core modules.

## 30.1.2

### Fixes

- `[jest-snapshot-utils]` Correct snapshot header regexp to work with newline across OSes ([#15803](https://github.com/jestjs/jest/pull/15803))

## 30.1.1

### Fixes

- `[jest-snapshot-utils]` Fix deprecated goo.gl snapshot warning not handling Windows end-of-line sequences ([#15800](https://github.com/jestjs/jest/pull/15800))
- `[jest-snapshot-utils]` Improve messaging about goo.gl snapshot link change ([#15821](https://github.com/jestjs/jest/pull/15821))

## 30.1.0

## Features

- `[jest-leak-detector]` Configurable GC aggressiveness regarding to V8 heap snapshot generation ([#15793](https://github.com/jestjs/jest/pull/15793/))
- `[jest-runtime]` Reduce redundant ReferenceError messages
- `[jest-core]` Include test modules that failed to load when --onlyFailures is active

### Fixes

- `[jest-snapshot-utils]` Fix deprecated goo.gl snapshot guide link not getting replaced with fully canonical URL ([#15787](https://github.com/jestjs/jest/pull/15787))
- `[jest-circus]` Fix `it.concurrent` not working with `describe.skip` ([#15765](https://github.com/jestjs/jest/pull/15765))
- `[jest-snapshot]` Fix mangled inline snapshot updates when used with Prettier 3 and CRLF line endings
- `[jest-runtime]` Importing from `@jest/globals` in more than one file no longer breaks relative paths ([#15773](https://github.com/jestjs/jest/pull/15773))

# Chore

- `[expect]` Update docblock for `toContain()` to display info on substring check ([#15789](https://github.com/jestjs/jest/pull/15789))

## 30.0.5

### Features

- `[jest-config]` Allow `testMatch` to take a string value
- `[jest-worker]` Let `workerIdleMemoryLimit` accept 0 to always restart worker child processes

### Fixes

- `[expect]` Fix `bigint` error ([#15702](https://github.com/jestjs/jest/pull/15702))

## 30.0.4

### Features

- `[expect]` The `Inverse` type is now exported ([#15714](https://github.com/jestjs/jest/pull/15714))
- `[expect]` feat: support `async functions` in `toBe` ([#15704](https://github.com/jestjs/jest/pull/15704))

### Fixes

- `[jest]` jest --onlyFailures --listTests now correctly lists only failed tests (#15700)
- `[jest-snapshot]` Handle line endings in snapshots ([#15708](https://github.com/jestjs/jest/pull/15708))

## 30.0.3

### Fixes

- `[jest-config]` Fix ESM TS config loading in a CJS project ([#15694](https://github.com/jestjs/jest/pull/15694))
- `[jest-core]` jest --onlyFailures --listTests now correctly lists only failed tests([#15700](https://github.com/jestjs/jest/pull/15700))

### Features

- `[jest-diff]` Show non-printable control characters to diffs ([#15696](https://github.com/jestjs/jest/pull/15696))

## 30.0.2

### Fixes

- `[jest-matcher-utils]` Make 'deepCyclicCopyObject' safer by setting descriptors to a null-prototype object ([#15689](https://github.com/jestjs/jest/pull/15689))
- `[jest-util]` Make garbage collection protection property writable ([#15689](https://github.com/jestjs/jest/pull/15689))

## 30.0.1

### Features

- `[jest-resolver]` Implement the `defaultAsyncResolver` ([#15679](https://github.com/jestjs/jest/pull/15679))

### Fixes

- `[jest-resolver]` Resolve builtin modules correctly ([#15683](https://github.com/jestjs/jest/pull/15683))
- `[jest-environment-node, jest-util]` Avoid setting globals cleanup protection symbol when feature is off ([#15684](https://github.com/jestjs/jest/pull/15684))

### Chore & Maintenance

- `[*]` Remove and deprecate `jest-repl` package ([#15673](https://github.com/jestjs/jest/pull/15673))
- `[jest-resolver]` Replace custom `isBuiltinModule` with node's `isBuiltin` ([#15685](https://github.com/jestjs/jest/pull/15685))

## 30.0.0

### Features

- `[*]` Renamed `globalsCleanupMode` to `globalsCleanup` and `--waitNextEventLoopTurnForUnhandledRejectionEvents` to `--waitForUnhandledRejections`
- `[expect]` Add `ArrayOf` asymmetric matcher for validating array elements. ([#15567](https://github.com/jestjs/jest/pull/15567))
- `[babel-jest]` Add option `excludeJestPreset` to allow opting out of `babel-preset-jest` ([#15164](https://github.com/jestjs/jest/pull/15164))
- `[expect]` Revert [#15038](https://github.com/jestjs/jest/pull/15038) to fix `expect(fn).toHaveBeenCalledWith(expect.objectContaining(...))` when there are multiple calls ([#15508](https://github.com/jestjs/jest/pull/15508))
- `[jest-circus, jest-cli, jest-config]` Add `waitNextEventLoopTurnForUnhandledRejectionEvents` flag to minimise performance impact of correct detection of unhandled promise rejections introduced in [#14315](https://github.com/jestjs/jest/pull/14315) ([#14681](https://github.com/jestjs/jest/pull/14681))
- `[jest-circus]` Add a `waitBeforeRetry` option to `jest.retryTimes` ([#14738](https://github.com/jestjs/jest/pull/14738))
- `[jest-circus]` Add a `retryImmediately` option to `jest.retryTimes` ([#14696](https://github.com/jestjs/jest/pull/14696))
- `[jest-circus, jest-jasmine2]` Allow `setupFilesAfterEnv` to export an async function ([#14749](https://github.com/jestjs/jest/pull/14749))
- `[jest-circus, jest-test-result]` Add `startedAt` timestamp in `TestCaseResultObject` within `onTestCaseResult` ([#15145](https://github.com/jestjs/jest/pull/15145))
- `[jest-cli]` Export `buildArgv` ([#15310](https://github.com/jestjs/jest/pull/15310))
- `[jest-config]` [**BREAKING**] Add `mts` and `cts` to default `moduleFileExtensions` config ([#14369](https://github.com/jestjs/jest/pull/14369))
- `[jest-config]` [**BREAKING**] Update `testMatch` and `testRegex` default option for supporting `mjs`, `cjs`, `mts`, and `cts` ([#14584](https://github.com/jestjs/jest/pull/14584))
- `[jest-config]` Loads config file from provided path in `package.json` ([#14044](https://github.com/jestjs/jest/pull/14044))
- `[jest-config]` Allow loading `jest.config.cts` files ([#14070](https://github.com/jestjs/jest/pull/14070))
- `[jest-config]` Show `rootDir` in error message when a `preset` fails to load ([#15194](https://github.com/jestjs/jest/pull/15194))
- `[jest-config]` Support loading TS config files using `esbuild-register` via docblock loader ([#15190](https://github.com/jestjs/jest/pull/15190))
- `[jest-config]` Allow passing TS config loader options via docblock comment ([#15234](https://github.com/jestjs/jest/pull/15234))
- `[jest-config]` If Node is running with type stripping enabled, do not require a TS loader ([#15480](https://github.com/jestjs/jest/pull/15480))
- `[@jest/core]` Group together open handles with the same stack trace ([#13417](https://github.com/jestjs/jest/pull/13417), & [#14789](https://github.com/jestjs/jest/pull/14789))
- `[@jest/core]` Add `perfStats` to surface test setup overhead ([#14622](https://github.com/jestjs/jest/pull/14622))
- `[@jest/core]` [**BREAKING**] Changed `--filter` to accept an object with shape `{ filtered: Array<string> }` to match [documentation](https://jestjs.io/docs/cli#--filterfile) ([#13319](https://github.com/jestjs/jest/pull/13319))
- `[@jest/core]` Support `--outputFile` option for [`--listTests`](https://jestjs.io/docs/cli#--listtests) ([#14980](https://github.com/jestjs/jest/pull/14980))
- `[@jest/core]` Stringify Errors properly with `--json` flag ([#15329](https://github.com/jestjs/jest/pull/15329))
- `[@jest/core, @jest/test-sequencer]` [**BREAKING**] Exposes `globalConfig` & `contexts` to `TestSequencer` ([#14535](https://github.com/jestjs/jest/pull/14535), & [#14543](https://github.com/jestjs/jest/pull/14543))
- `[jest-each]` Introduce `%$` option to add number of the test to its title ([#14710](https://github.com/jestjs/jest/pull/14710))
- `[@jest/environment]` [**BREAKING**] Remove deprecated `jest.genMockFromModule()` ([#15042](https://github.com/jestjs/jest/pull/15042))
- `[@jest/environment]` [**BREAKING**] Remove unnecessary defensive code ([#15045](https://github.com/jestjs/jest/pull/15045))
- `[jest-environment-jsdom]` [**BREAKING**] Upgrade JSDOM to v22 ([#13825](https://github.com/jestjs/jest/pull/13825))
- `[@jest/environment-jsdom-abstract]` Introduce new package which abstracts over the `jsdom` environment, allowing usage of custom versions of JSDOM ([#14717](https://github.com/jestjs/jest/pull/14717))
- `[jest-environment-node]` Update jest environment with dispose symbols `Symbol` ([#14888](https://github.com/jestjs/jest/pull/14888) & [#14909](https://github.com/jestjs/jest/pull/14909))
- `[expect, @jest/expect]` [**BREAKING**] Add type inference for function parameters in `CalledWith` assertions ([#15129](https://github.com/jestjs/jest/pull/15129))
- `[@jest/expect-utils]` Properly compare all types of `TypedArray`s ([#15178](https://github.com/jestjs/jest/pull/15178))
- `[@jest/fake-timers]` [**BREAKING**] Upgrade `@sinonjs/fake-timers` to v13 ([#14544](https://github.com/jestjs/jest/pull/14544) & [#15470](https://github.com/jestjs/jest/pull/15470))
- `[@jest/fake-timers]` Exposing new modern timers function `advanceTimersToFrame()` which advances all timers by the needed milliseconds to execute callbacks currently scheduled with `requestAnimationFrame` ([#14598](https://github.com/jestjs/jest/pull/14598))
- `[jest-matcher-utils]` Add `SERIALIZABLE_PROPERTIES` to allow custom serialization of objects ([#14893](https://github.com/jestjs/jest/pull/14893))
- `[jest-mock]` Add support for the Explicit Resource Management proposal to use the `using` keyword with `jest.spyOn(object, methodName)` ([#14895](https://github.com/jestjs/jest/pull/14895))
- `[jest-reporters]` Add support for [DEC mode 2026](https://gist.github.com/christianparpart/d8a62cc1ab659194337d73e399004036) ([#15008](https://github.com/jestjs/jest/pull/15008))
- `[jest-resolver]` Support `file://` URLs as paths ([#15154](https://github.com/jestjs/jest/pull/15154))
- `[jest-resolve,jest-runtime,jest-resolve-dependencies]` Pass the conditions when resolving stub modules ([#15489](https://github.com/jestjs/jest/pull/15489))
- `[jest-runtime]` Exposing new modern timers function `jest.advanceTimersToFrame()` from `@jest/fake-timers` ([#14598](https://github.com/jestjs/jest/pull/14598))
- `[jest-runtime]` Support `import.meta.filename` and `import.meta.dirname` (available from [Node 20.11](https://nodejs.org/en/blog/release/v20.11.0)) ([#14854](https://github.com/jestjs/jest/pull/14854))
- `[jest-runtime]` Support `import.meta.resolve` ([#14930](https://github.com/jestjs/jest/pull/14930))
- `[jest-runtime]` [**BREAKING**] Make it mandatory to pass `globalConfig` to the `Runtime` constructor ([#15044](https://github.com/jestjs/jest/pull/15044))
- `[jest-runtime]` Add `unstable_unmockModule` ([#15080](https://github.com/jestjs/jest/pull/15080))
- `[jest-runtime]` Add `onGenerateMock` transformer callback for auto generated callbacks ([#15433](https://github.com/jestjs/jest/pull/15433) & [#15482](https://github.com/jestjs/jest/pull/15482))
- `[jest-runtime]` [**BREAKING**] Use `vm.compileFunction` over `vm.Script` ([#15461](https://github.com/jestjs/jest/pull/15461))
- `[@jest/schemas]` Upgrade `@sinclair/typebox` to v0.34 ([#15450](https://github.com/jestjs/jest/pull/15450))
- `[@jest/types]` `test.each()`: Accept a readonly (`as const`) table properly ([#14565](https://github.com/jestjs/jest/pull/14565))
- `[@jest/types]` Improve argument type inference passed to `test` and `describe` callback functions from `each` tables ([#14920](https://github.com/jestjs/jest/pull/14920))
- `[jest-snapshot]` [**BREAKING**] Add support for [Error causes](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/cause) in snapshots ([#13965](https://github.com/jestjs/jest/pull/13965))
- `[jest-snapshot]` Support Prettier 3 ([#14566](https://github.com/jestjs/jest/pull/14566))
- `[@jest/util-snapshot]` Extract utils used by tooling from `jest-snapshot` into its own package ([#15095](https://github.com/jestjs/jest/pull/15095))
- `[pretty-format]` [**BREAKING**] Do not render empty string children (`''`) in React plugin ([#14470](https://github.com/jestjs/jest/pull/14470))

### Fixes

- `[expect]` Show `AggregateError` to display ([#15346](https://github.com/jestjs/jest/pull/15346))
- `[*]` Replace `exit` with `exit-x` ([#15399](https://github.com/jestjs/jest/pull/15399))
- `[babel-plugin-jest-hoist]` Use `denylist` instead of the deprecated `blacklist` for Babel 8 support ([#14109](https://github.com/jestjs/jest/pull/14109))
- `[babel-plugin-jest-hoist]` Do not rely on buggy Babel behaviour ([#15415](https://github.com/jestjs/jest/pull/15415))
- `[expect]` Check error instance type for `toThrow/toThrowError` ([#14576](https://github.com/jestjs/jest/pull/14576))
- `[expect]` Improve diff for failing `expect.objectContaining` ([#15038](https://github.com/jestjs/jest/pull/15038))
- `[expect]` Use `Array.isArray` to check if an array is an `Array` ([#15101](https://github.com/jestjs/jest/pull/15101))
- `[expect]` Fix Error `cause` assertion errors ([#15339](https://github.com/jestjs/jest/pull/15339))
- `[jest-changed-files]` Print underlying errors when VCS commands fail ([#15052](https://github.com/jestjs/jest/pull/15052))
- `[jest-changed-files]` Abort `sl root` call if output resembles a steam locomotive ([#15053](https://github.com/jestjs/jest/pull/15053))
- `[jest-circus]` [**BREAKING**] Prevent false test failures caused by promise rejections handled asynchronously ([#14315](https://github.com/jestjs/jest/pull/14315))
- `[jest-circus]` Replace recursive `makeTestResults` implementation with iterative one ([#14760](https://github.com/jestjs/jest/pull/14760))
- `[jest-circus]` Omit `expect.hasAssertions()` errors if a test already has errors ([#14866](https://github.com/jestjs/jest/pull/14866))
- `[jest-circus, jest-expect, jest-snapshot]` Pass `test.failing` tests when containing failing snapshot matchers ([#14313](https://github.com/jestjs/jest/pull/14313))
- `[jest-circus]` Concurrent tests now emit jest circus events at the correct point and in the expected order. ([#15381](https://github.com/jestjs/jest/pull/15381))
- `[jest-cli]` [**BREAKING**] Validate CLI flags that require arguments receives them ([#14783](https://github.com/jestjs/jest/pull/14783))
- `[jest-config]` Make sure to respect `runInBand` option ([#14578](https://github.com/jestjs/jest/pull/14578))
- `[jest-config]` Support `testTimeout` in project config ([#14697](https://github.com/jestjs/jest/pull/14697))
- `[jest-config]` Support `coverageReporters` in project config ([#14830](https://github.com/jestjs/jest/pull/14830))
- `[jest-config]` Allow `reporters` in project config ([#14768](https://github.com/jestjs/jest/pull/14768))
- `[jest-config]` Allow Node16/NodeNext/Bundler `moduleResolution` in project's tsconfig ([#14739](https://github.com/jestjs/jest/pull/14739))
- `[@jest/create-cache-key-function]` Correct the return type of `createCacheKey` ([#15159](https://github.com/jestjs/jest/pull/15159))
- `[jest-each]` Allow `$keypath` templates with `null` or `undefined` values ([#14831](https://github.com/jestjs/jest/pull/14831))
- `[@jest/expect-utils]` Fix comparison of `DataView` ([#14408](https://github.com/jestjs/jest/pull/14408))
- `[@jest/expect-utils]` [**BREAKING**] exclude non-enumerable in object matching ([#14670](https://github.com/jestjs/jest/pull/14670))
- `[@jest/expect-utils]` Fix comparison of `URL` ([#14672](https://github.com/jestjs/jest/pull/14672))
- `[@jest/expect-utils]` Check `Symbol` properties in equality ([#14688](https://github.com/jestjs/jest/pull/14688))
- `[@jest/expect-utils]` Catch circular references within arrays when matching objects ([#14894](https://github.com/jestjs/jest/pull/14894))
- `[@jest/expect-utils]` Fix not addressing to Sets and Maps as objects without keys ([#14873](https://github.com/jestjs/jest/pull/14873))
- `[jest-haste-map]` Fix errors or clobbering with multiple `hasteImplModulePath`s ([#15522](https://github.com/jestjs/jest/pull/15522))
- `[jest-leak-detector]` Make leak-detector more aggressive when running GC ([#14526](https://github.com/jestjs/jest/pull/14526))
- `[jest-runtime]` Properly handle re-exported native modules in ESM via CJS ([#14589](https://github.com/jestjs/jest/pull/14589))
- `[jest-runtime]` Refactor `_importCoreModel` so required core module is consistent if modified while loading ([#15517](https://github.com/jestjs/jest/pull/15517))
- `[jest-schemas, jest-types]` [**BREAKING**] Fix type of `testFailureExitCode` config option([#15232](https://github.com/jestjs/jest/pull/15232))
- `[jest-util]` Make sure `isInteractive` works in a browser ([#14552](https://github.com/jestjs/jest/pull/14552))
- `[pretty-format]` [**BREAKING**] Print `ArrayBuffer` and `DataView` correctly ([#14290](https://github.com/jestjs/jest/pull/14290))
- `[pretty-format]` Fixed a bug where "anonymous custom elements" were not being printed as expected. ([#15138](https://github.com/jestjs/jest/pull/15138))
- `[jest-cli]` When specifying paths on the command line, only match against the relative paths of the test files ([#12519](https://github.com/jestjs/jest/pull/12519))
  - [**BREAKING**] Changes `testPathPattern` configuration option to `testPathPatterns`, which now takes a list of patterns instead of the regex.
  - [**BREAKING**] `--testPathPattern` is now `--testPathPatterns`
  - [**BREAKING**] Specifying `testPathPatterns` when programmatically calling `watch` must be specified as `new TestPathPatterns(patterns)`, where `TestPathPatterns` can be imported from `@jest/pattern`
- `[jest-reporters, jest-runner]` Unhandled errors without stack get correctly logged to console ([#14619](https://github.com/jestjs/jest/pull/14619))
- `[jest-util]` Always load `mjs` files with `import` ([#15447](https://github.com/jestjs/jest/pull/15447))
- `[jest-worker]` Properly handle a circular reference error when worker tries to send an assertion fails where either the expected or actual value is circular ([#15191](https://github.com/jestjs/jest/pull/15191))
- `[jest-worker]` Properly handle a BigInt when worker tries to send an assertion fails where either the expected or actual value is BigInt ([#15191](https://github.com/jestjs/jest/pull/15191))
- `[expect]` Resolve issue where `ObjectContaining` matched non-object values. [#15463](https://github.com/jestjs/jest/pull/15463).
  - Adds a `conditional/check` to ensure the argument passed to `expect` is an object.
  - Add unit tests for new `ObjectContaining` behavior.
  - Remove `invalid/wrong` test case assertions for `ObjectContaining`.
- `[jest-worker]` Addresses incorrect state on exit ([#15610](https://github.com/jestjs/jest/pull/15610))

### Performance

- `[*]` [**BREAKING**] Bundle all of Jest's modules into `index.js` ([#12348](https://github.com/jestjs/jest/pull/12348), [#14550](https://github.com/jestjs/jest/pull/14550) & [#14661](https://github.com/jestjs/jest/pull/14661))
- `[jest-haste-map]` Only spawn one process to check for `watchman` installation ([#14826](https://github.com/jestjs/jest/pull/14826))
- `[jest-runner]` Better cleanup `source-map-support` after test to resolve (minor) memory leak ([#15233](https://github.com/jestjs/jest/pull/15233))
- `[jest-resolver]` Migrate `resolve` and `resolve.exports` to `unrs-resolver` ([#15619](https://github.com/jestjs/jest/pull/15619))
- `[jest-circus, jest-environment-node, jest-repl, jest-runner, jest-util]` Cleanup global variables on environment teardown to reduce memory leaks ([#15215](https://github.com/jestjs/jest/pull/15215) & [#15636](https://github.com/jestjs/jest/pull/15636) & [#15643](https://github.com/jestjs/jest/pull/15643))

### Chore & Maintenance

- `[jest-environment-jsdom, jest-environment-jsdom-abstract]` Increased version of jsdom to `^26.0.0` ([#15473](https://github.com/jestjs/jest/pull/15473))
- `[*]` Increase version of `micromatch` to `^4.0.7` ([#15082](https://github.com/jestjs/jest/pull/15082))
- `[*]` [**BREAKING**] Drop support for Node.js versions 14, 16, 19, 21 and 23 ([#14460](https://github.com/jestjs/jest/pull/14460), [#15118](https://github.com/jestjs/jest/pull/15118), [#15623](https://github.com/jestjs/jest/pull/15623), [#15640](https://github.com/jestjs/jest/pull/15640))
- `[*]` [**BREAKING**] Drop support for `typescript@4.3`, minimum version is now `5.4` ([#14542](https://github.com/jestjs/jest/pull/14542), [#15621](https://github.com/jestjs/jest/pull/15621))
- `[*]` Depend on exact versions of monorepo dependencies instead of `^` range ([#14553](https://github.com/jestjs/jest/pull/14553))
- `[*]` [**BREAKING**] Add ESM wrapper for all of Jest's modules ([#14661](https://github.com/jestjs/jest/pull/14661))
- `[*]` [**BREAKING**] Upgrade to `glob@10` ([#14509](https://github.com/jestjs/jest/pull/14509))
- `[*]` Use `TypeError` over `Error` where appropriate ([#14799](https://github.com/jestjs/jest/pull/14799))
- `[docs]` Fix typos in `CHANGELOG.md` and `packages/jest-validate/README.md` ([#14640](https://github.com/jestjs/jest/pull/14640))
- `[docs]` Don't use alias matchers in docs ([#14631](https://github.com/jestjs/jest/pull/14631))
- `[babel-jest, babel-preset-jest]` [**BREAKING**] Increase peer dependency of `@babel/core` to `^7.11` ([#14109](https://github.com/jestjs/jest/pull/14109))
- `[babel-jest, @jest/transform]` Update `babel-plugin-istanbul` to v6 ([#15156](https://github.com/jestjs/jest/pull/15156))
- `[babel-plugin-jest-hoist]` Move unnecessary `dependencies` to `devDependencies` ([#15010](https://github.com/jestjs/jest/pull/15010))
- `[expect]` [**BREAKING**] Remove `.toBeCalled()`, `.toBeCalledTimes()`, `.toBeCalledWith()`, `.lastCalledWith()`, `.nthCalledWith()`, `.toReturn()`, `.toReturnTimes()`, `.toReturnWith()`, `.lastReturnedWith()`, `.nthReturnedWith()` and `.toThrowError()` matcher aliases ([#14632](https://github.com/jestjs/jest/pull/14632))
- `[jest-cli, jest-config, @jest/types]` [**BREAKING**] Remove deprecated `--init` argument ([#14490](https://github.com/jestjs/jest/pull/14490))
- `[jest-config, @jest/core, jest-util]` Upgrade `ci-info` ([#14655](https://github.com/jestjs/jest/pull/14655))
- `[jest-mock]` [**BREAKING**] Remove `MockFunctionMetadataType`, `MockFunctionMetadata` and `SpyInstance` types ([#14621](https://github.com/jestjs/jest/pull/14621))
- `[@jest/reporters]` Upgrade `istanbul-lib-source-maps` ([#14924](https://github.com/jestjs/jest/pull/14924))
- `[jest-schemas]` Upgrade `@sinclair/typebox` ([#14775](https://github.com/jestjs/jest/pull/14775))
- `[jest-transform]` Upgrade `write-file-atomic` ([#14274](https://github.com/jestjs/jest/pull/14274))
- `[jest-util]` Upgrade `picomatch` to v4 ([#14653](https://github.com/jestjs/jest/pull/14653) & [#14885](https://github.com/jestjs/jest/pull/14885))
- `[docs] Append to NODE_OPTIONS, not overwrite ([#14730](https://github.com/jestjs/jest/pull/14730))`
- `[docs]` Updated `.toHaveBeenCalled()` documentation to correctly reflect its functionality ([#14842](https://github.com/jestjs/jest/pull/14842))
- `[docs]` Link NestJS documentation on testing with Jest ([#14940](https://github.com/jestjs/jest/pull/14940))
- `[docs]` `Revised documentation for .toHaveBeenCalled()` to accurately depict its functionality. ([#14853](https://github.com/jestjs/jest/pull/14853))
- `[docs]` Removed ExpressJS reference link from documentation due to dead link ([#15270](https://github.com/jestjs/jest/pull/15270))
- `[docs]` Correct broken links in docs ([#15359](https://github.com/jestjs/jest/pull/15359))

## Older Changelog Entries

For older CHANGELOG entries see [`CHANGELOG_PRE_v30.md`](CHANGELOG_PRE_v30.md).
