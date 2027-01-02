# Jest 31 blog post: plan and tracker

Working notes, not published. Delete this file when the post ships.

**Last checked:** 2027-01-02 (`main` at `faf34fc54`)

Status: ✅ landed · 🟡 open PR · 💡 idea or issue without a ready PR

## How previous posts go

| Post | Words | Shape |
| --- | --- | --- |
| [26](blog/2020-05-05-jest-26.md) | 1200 | Strategy first (shrinking the install), breaking changes with migration notes, then features |
| [27](blog/2021-05-25-jest-27.md) | 1300 | Features, then "Flipping defaults" with the reason and the opt-out for each one, then removals |
| [28](blog/2022-04-25-jest-28.md) | 1500 | Short breaking-changes section that points to the guide, then one heading per feature, future, thanks |
| [29](blog/2022-08-25-jest-29.md) | 150 | Three breaking changes and links |
| [30](blog/2025-06-04-jest-30.md) | 1900 | Breaking list, performance with a real-world table, features with a snippet and docs link each, known issues, what's next, thanks |

What they share:

- The title is `Jest N: <tagline>`. The intro is one or two paragraphs and links to the upgrade guide.
- Only the breaking changes most people will hit are listed. The rest is left to the guide and the changelog.
- Each feature gets a few sentences, one short snippet, a docs link and credit to the contributor.
- They say what comes next, then thank contributors. 27 to 29 use `<!--truncate-->`; 30 does not.

27 is the closest model: 31 is also a release that flips defaults. Promises to follow up on: 30 promised more frequent majors, a leaner core and `globalsCleanup: 'on'` by default. 26 said Babel would stop being a default once V8 coverage and native ESM were stable.

## Focus

Three themes: **features**, **performance** and **native ESM**. Performance gets as much weight as features, since it is a huge part of the work in 31: 52 merged PRs since 30.5.2 have `perf` in the title, and more fix memory leaks. Name it in the intro, not only in its own section. ESM comes third, with ESM bug fixes counted as part of the ESM story. Everything else is kept short or left to the upgrade guide.

Each theme covers 30.1 to 30.5 and 31 together. Readers care about what they get, not which minor it came in, but each item says which version it needs.

Title ideas:

- Jest 31: Faster, and Closer to Node
- Jest 31: Native ESM Grows Up
- Jest 31: Shards That Add Up (only if #17007 lands)
- Jest 31: New Defaults, Less Babel (only if #16637 and #16638 land)

## Outline

1. **Intro.** Most people missed the 30.x minors, so this post covers them too. Install command and upgrade guide.
2. **Breaking changes.** A short list: Node, TypeScript, JSON imports, stricter matchers, and the defaults that land. Link to the guide.
3. **Features**
   - Merging shards, first and with the most space (if #17007 lands)
   - `whenCalledWith`
   - `test.concurrent` runs `beforeEach` and `afterEach`
   - TypeScript without a transformer, and configs in TypeScript with Node or any loader
   - Retrying a whole `describe`
   - Fake timers: `Temporal` and tick modes
   - Better failures: `AggregateError` and `cause`
   - Fewer runs that pass without checking anything: stricter matchers, and errors for typos in options
   - jsdom 31
   - A short list: `defineConfig`, `--collectTests`, the agent reporter
4. **Performance and memory**, told by what readers notice. See "How to tell it".
   - One table for real projects: 29, 30 and 31
   - Every test file is cheaper, and barrel files load faster
   - Assertions, and files with many tests
   - Coverage
   - Memory
   - Starting, exiting and watch mode
   - Thanks to @bmish by name
5. **Native ESM**
   - Where it stands: still needs `--experimental-vm-modules`, best on Node 24.9+
   - `require(esm)`
   - Automocks and `__mocks__`
   - Matches Node: import attributes, `import.meta`, `module-sync`, module format
   - Bugs that are gone
   - Faster: Jest's own modules compiled once per worker, graphs with top-level await, shared CommonJS files
   - What is still missing: `jest.mock` for ESM
6. **What's next** and **thanks**

## Features

| Weight | Item | Since | PRs | Notes |
| --- | --- | --- | --- | --- |
| **Top** | Save shards and merge them: `--saveShard` and `--mergeShards` | 31? | #17007 | Yours, draft. **Highlight this first if it lands.** One summary, one coverage report and one `coverageThreshold` check for all shards (#12751). Today each shard checks the threshold against its own coverage only. Works with both coverage providers, and custom reporters and `--json` get the same as in a full run, apart from coverage per test file. 10,000 small tests with V8 coverage: saving adds about 0.14 s to a shard, merging takes 0.23 s. Snippet: `jest --shard=1/3 --coverage --saveShard` on each machine, then `jest --mergeShards`. A CI example would help. |
| Lead | `mockFn.whenCalledWith(...args)` | 30.5 | #16053 | By @timkindberg. Asked for in #6180 and #13811. The snippet in the 30.5.0 release notes can be reused. #16750 (31, by @osfv) fixes branches lost after `withImplementation`. |
| Lead | TypeScript type stripping | 30.5.2 | #16421 | Used when no transformer claims the file. No `.tsx`, `enum`, `namespace` or parameter properties. Sets up #16637. |
| Lead | Describe-level retries | 30.5 | #16322 | By @soltonigiri. `jest.retryTimes(3, {entireDescribe: true})`. |
| Lead | `Temporal` in fake timers | 30.4 | #16128, #16131 | `Temporal.Now.*` is faked, and durations and instants are accepted. A realm mismatch on Node 26 is fixed in 31 (#16504, by @stephenh). |
| Short | `AggregateError` and nested `cause` in failures | 30.5 | #16316 | By @aojunhao123. The PR has good before and after output. |
| Short | `.resolves` and `.rejects` failures show the original error | 31 | #16484 | By @eduardorittner. Same section as `AggregateError`. The PR has before and after output. |
| Short | Snapshot diffs show only what changed when lines are indented | 31 | #17001 | Yours. Closes #9863, from 2020. Before, unchanged lines of an error message or CSS could show as changed. |
| Lead | `mockReset` returns a mock to its initial implementation | 31 | #16984 | By @bmish. Also `resetAllMocks` and `resetMocks: true`. A spy calls the original method again. Makes `resetMocks` practical. Was in 29.4 and reverted in 29.6.3. Matches Vitest. Breaking. |
| Lead | The summary lists flaky tests that passed on a retry | 31 | #16986 | By @bmish. With `jest.retryTimes()`. `--json` and reporters get `failedAttempts`. The PR has sample output. |
| Short | `URLSearchParams`, `FormData` and `Headers` print their entries | 31 | #16894 | By @bmish. They printed as empty, so their snapshots passed whatever they contained. Breaking. |
| Short | Watch mode reruns when a file changes during a run | 31 | #16562 | By @bardrop. Before, the change was not tested until the next one. |
| Lead | `test.concurrent` runs `beforeEach` and `afterEach` | 31 | #16785, #16340, #16603 | By @SICG1. Closes #7997 (23 👍). The hooks were skipped without a warning, so tests ran without their setup. Each test also has its own assertion count (by @arronKler), and overlapping tests can `require()` and use fake timers (by @HiranmayaGundu). Breaking. |
| Lead | TypeScript configs load with Node, or with any loader | 31 | #16854 | By @bmish. Closes #13143. `@jest-config-loader` can name any package or file, such as one that uses `tsx`. The built-in `ts-node` and `esbuild-register` loaders are gone. Breaking. |
| Lead | Jest tells you when it is not doing what you asked | 31 | #16830, #16832, #16836, #16837, #16838, #16840, #16841, #16845, #16847, #16868, #16835, #16844, #16851, #16852, #16910, #16892, #16901, #17066 | By @bmish. Breaking. Typos and invalid values used to be ignored, so CI could pass without testing anything. Best examples: a broken snapshot file counted as empty, `--selectProjects` ignored unknown names, and `testFailureExitCode: 256` let a failed run exit with 0. |
| Short | `jest.setTimeout()` works inside tests and hooks | 31 | #16761 | By @RamiNoodle733. It did nothing there since Jest 27 (#11543). Breaking. |
| Short | jsdom 31 | 31 | #16746 | Yours. Up from jsdom 26. `window.matchMedia` exists, `click()` dispatches a `PointerEvent`, and canvas comes from `@napi-rs/canvas`. Breaking. |
| Short | Mocking one image no longer mocks all of them | 31 | #16775 | Yours. With `moduleNameMapper` sending every image to one stub, each path keeps its own mock (#10458, 20 👍). Breaking. |
| Short | `defineConfig` and `mergeConfig` | 30.3 | #15844 | By @ahnpnl. |
| Short | Agent reporter | 30.3 | 3f1793206 | By @cpojer. Prints only failures and the summary when an AI agent runs Jest. Not in the docs yet. |
| Short | `--collectTests` | 30.4, 30.5 | #16006, #16259 | Lists tests without running them. `.each` is expanded since 30.5 (@alexander-turner). |
| Short | `jest.setTimerTickMode()` | 30.3 | #15871 | By @atscott. |
| List | React 19 in `pretty-format` | 30.4 | #16123 |  |
| List | `jest.config.mts` | 30.4 | #16005 |  |
| List | Per-project `verbose` and `silent` | 30.4 | #16133 |  |
| List | Runner options as `['runner', {…}]` | 30.4.1 | #16141 |  |
| List | `workerGracefulExitTimeout` | 30.4 | #15984 |  |
| List | `@parcel/watcher` replaces the old watchers | 30.5 | #16188, #16187 | More reliable without watchman, mostly on Windows |

## Performance and memory

### How to tell it

Do not list PRs. Open with one table of real projects, then one short paragraph per group with its best number. Link to the changelog for the rest.

| Group | Say | PRs |
| --- | --- | --- |
| Every test file is cheaper | Globals are about 100 times faster to read in the node environment, modules are no longer read again for every test file, and Node 22 no longer slows down over time | #16825, #16477, #16553, #16707, #16782, #16736 |
| Barrel files | Importing one icon from the `@mui/icons-material` barrel loads 10,600 modules. A cold run of 24 such files went from 25.2 to 20.6 s | #16947, #16951 |
| Native ESM | Test files start about 11 ms sooner with the flag, and one large graph with top-level await loaded about 10 times faster | #16816, #16737, #16763 |
| Assertions and many tests | Faster `toEqual`, less work per test, faster failure messages and `console.log` | #16798, #16770, #16826, #16713, #16715, #16764, #16818, #16855, #16856 |
| Coverage | Babel coverage is copied and merged faster, V8 coverage needs far less memory | #16821, #16814, #16506, #16938, #16647, #16452 |
| Memory | Failed tests and open handles no longer keep test files in memory, and fixtures are released when their `describe` block ends (216 to 16 MB) | #16738, #16714, #16712, #16741, #16732, #16705, #17012 |
| Start, exit and watch mode | Fewer idle workers, no 100 ms wait at the end, one file index for projects that share a root | #16802, #16827, #16828, #16796, #16820 |

Be careful with:

- Adding numbers up. Each was measured alone, often on a microbenchmark. Only the real-project table can say how much faster 31 is.
- Real suites. They gained less than the microbenchmarks: 2 to 14% from #16825, and mostly 1 to 5% from the others.
- Fixes for regressions from 30.5 (#16705, #16732). They are not gains over 30.4.
- jsdom. It does not get the faster globals.

### All items

| Weight | Item | Since | PRs | Number to quote |
| --- | --- | --- | --- | --- |
| Lead | Reading a global is about 100 times faster in the node environment | 31 | #16825 | **The headline of this section.** By @bmish. Tests get an ordinary global object instead of a `Proxy`. Ten runs of real suites from a private monorepo: four took 10 to 14% less time, the others 2 to 5%. The two smallest gains are within the noise. jsdom does not get faster. Breaking. |
| Lead | A worker on Node 22 no longer slows down with every test file | 31 | #16553 | By @maschwenk. 400 files with `-i`: 10.3 s to 4.9 s on Node 22. Explains part of #15718, "Jest 30 slower than 29". |
| Lead | Modules are not read from disk again for every test file | 31 | #16477 | By @danielnc. A CI run with 162 test files went from 572 s to 465 s (measured by @bodia-uz in #16524, the same fix). Sentry saw savings too. |
| Lead | V8 coverage uses much less memory | 31 | #16647, #16452 | #16647: after 15 files on Node 22, 250 MB to 37 MB. #16452, by @benjaminkincses, keeps repeated results once (#14287, where memory grew toward 16 GB). It has no before and after number. |
| Lead | Files with many tests run faster | 31 | #16713, #16715 | 50,000 empty tests in one file: 2420 to 1750 ms from #16713, and 2370 to 1718 ms from #16715. Measured one at a time, so measure both together before quoting. |
| Lead | Test files that log a lot are faster | 31 | #16764 | 5,000 `console.log` calls in one file: 2.7 s to 1.1 s |
| Lead | `toEqual`, `toStrictEqual` and `toMatchObject` are faster | 31 | #16798, #16770 | #16798 by @bmish. 200 tests that compare 100 nested records with each matcher: 1256 to 957 ms. #16770: objects with 20 keys, 30 to 5.4 µs. Measured one at a time. |
| Lead | Less memory and CPU per test file in real suites | 31 | #16782, #16783 | By @bmish. Four suites from a private monorepo: #16782 used 1 to 3% fewer CPU instructions. #16783 used 1 to 4% fewer and 2 to 9% less peak memory, in suites that load `debug` with an ESM `supports-color`. |
| Lead | Barrel files load faster | 31 | #16947, #16951 | Yours. 24 test files that import from the `@mui/icons-material` barrel, cold cache: 25.2 to 20.6 s with #16947. One such file with a warm cache: about 3.0 to 2.7 s with #16951. |
| Short | Jest starts only the workers it needs | 31 | #16802, #16799 | By @bmish. A small run with 13 workers: 39 to 47% less CPU time, about the same wall time. Most visible in watch mode. |
| Short | Jest starts and exits faster | 31 | #16827, #16828, #16796 | By @bmish. The end of a run no longer waits for a 100 ms timer: 7 to 12% on three real suites, nothing on a fourth. Not loading `yargs`: about 3% on two real suites. Small projects are indexed without workers: 146 to 107 ms for `--listTests` without a cache. |
| Short | Failure messages are faster | 31 | #16818, #16819, #16817, #16855, #16856 | Diff of 200 changed objects: 15.6 to 3.5 ms. A failed `toEqual` on 16,000 objects: 144 to 60 ms. An error on line 300 of a 2,500-line test file: 5.3 to 0.7 ms. |
| Short | Files with many snapshots and skipped tests are faster | 31 | #16815 | By @bmish. 2,000 snapshots: 559 to 319 ms. 500: 311 to 294 ms. |
| Short | Fewer dependencies | 31 | #16853, #16857, #16858, #16860, #16760 | By @bmish. `execa`, `anymatch`, `parse-json`, `dedent` and `write-file-atomic` are gone. Replacing `execa` alone removes 8 packages from a default install. Count the total for the release, since more may land. |
| Short | First runs are faster | 31 | #16760 | By @bmish. Writing the transform cache: 2 to 5% less wall time in three suites. |
| Short | Many projects are cheaper | 31 | #16820, #16797, #16801 | By @bmish. Projects that share a root share one file index. Without a cache: 1088 to 944 ms and 21% less peak memory. 80 projects passed to `--projects`: 189 to 142 ms. |
| Short | `undici` loads only when a test uses it | 31 | #16768 | Loading the node environment: 14.7 to 2.7 ms per worker |
| Short | Mock functions use less memory | 31 | #16805 | By @bmish. 10,000 unused mocks: 37.1 to 31.4 MB. |
| Lead | Fixtures are released when their `describe` block ends | 31 | #17012 | Yours. 50 blocks that each load a 4 MB fixture: 216 to 16 MB of heap at the end of the file. Breaking only for custom environments. |
| Lead | `expect()` creates only the matchers it uses | 31 | #16826 | By @bmish. `toBe`: 5.0 to 1.3 µs, and 15.7 to 3.7 µs with 70 custom matchers, as with `jest-extended`. |
| Short | `toMatchObject` handles objects that link to each other | 31 | #16998 | Yours. 5 objects that all link to each other: 10.7 to 0.035 ms. It also stops rejecting circular objects with extra properties. |
| Short | Snapshot code loads faster in every test file | 31 | #17017 | Yours. 500 small test files: 2503 to 2340 ms |
| Short | A slow config function runs once | 31 | #16909 | By @bmish. A config that takes 500 ms: 1.39 to 0.65 s for a small run with one project |
| List | Large arrays on `globalThis` are cleaned up at once | 31 | #16990 | Yours. Do not quote the numbers: the slow cleanup was never in a release. |
| Short | Source maps are kept across test files | 31 | #16997 | Yours. For files that Jest did not transform. A 1.6 MB inline map: 31 to 0.02 ms per lookup. |
| Short | `--findRelatedTests` is faster on Windows | 31 | #16956 | By @Majkey25. 64 paths in 30,000 files: 1,990 to 329 ms |
| Lead | Failed test files no longer stay in memory with `--runInBand` | 31 | #16738, #16714, #16712, #16741 | By @bmish and you. 8 failing files that each hold a 40 MB array: 339 MB to 62 MB. Covers failed tests, files that fail to load, and `jest-jasmine2`. |
| Lead | Open sockets and timers no longer keep a test file in memory | 31 | #16732, #16705 | By @bmish. Fixes regressions from 30.5, so do not present them as gains over 30.4. A private monorepo suite ended at 415 MB instead of 739 MB with #16732. |
| Short | `moduleNameMapper` is cheaper | 31 | #16736, #16708 | #16736 by @bmish. 40 test files with 400 modules each and every import mapped: 0.94 s to 0.70 s. Real suites gained 0 to 4% CPU. |
| Short | Reading `error.stack` is faster | 31 | #16706 | Inside a test: 102 to 15 µs. Helps libraries that create errors while they load. |
| Short | Files without mocks are hoisted faster | 31 | #16949 | Yours. Transforming a file with 200 statements and no mocks: 15.25 to 13.13 ms, where an empty plugin takes 12.37. Small, so one line at most. |
| Short | Jest's own modules are read once per worker | 31 | #16707 | The reads were 5.5% of a profiled run |
| Short | No walk through `node_modules` when finding files | 31 | #16744, #16716 | #16744 by @osfv. No timing in either PR, only fewer directory reads. |
| List | Smaller savings | 31 | #16709, #16711, #16723, #16753, #16765, #16766, #16767, #16769, #16787, #16800, #16803, #16804, #16806 | About 1.2 KB less memory per loaded CommonJS module from #16709 |
| Lead | Babel coverage is much faster when test files load many modules | 31 | #16821, #16814, #16938, #16506 | #16821 and #16814 by @bmish, #16506 by @zaqqaz. 60 test files with 300 modules each. In band: #16821 took 7.9 to 5.4 s, then #16814 5.24 to 4.09 s. With 4 workers: 3.76 to 2.60 s, all from #16814. #16938, by @GNP50, takes another 200 files with 1,500 modules from 18.2 to 16.3 s in band. |
| Short | VCS roots are looked up once in watch mode | 31 | #16434 | By @Sanjays2402. Helps `--onlyChanged` with many projects. |
| Lead | Module resolution | 30.5 | #16371, #16373 | 6900 to 2044 ns per warm resolution (microbenchmark on this repo) |
| Short | `source-map-support` replaced | 30.5 | #16327 | Fixes a leak that kept every finished test file's sandbox in memory |
| Short | Lazy Babel in `jest-snapshot` | 30.5 | #16387 | About 200 fewer modules in every test process |
| Short | No watchman processes on warm runs | 30.5 | #16386 | 16 spawns to 0 in this repo, about 330 ms of an 800 ms run |
| Short | Less work per `require` | 30.5 | #16376 |  |
| Short | Globals cleanup covers plain objects, arrays, class instances and functions | 31 | #16691 | Goes with the new default, #16633 |
| Short | Overwritten globals are released right away | 31 | #16825 | A 4 MB array put on the same global 24 times: heap of 123 to 31 MB (#16611) |

## Native ESM

### New capabilities

| Weight | Item | Since | PRs | Notes |
| --- | --- | --- | --- | --- |
| Lead | `require(esm)` | 30.4 | #16074, #16062, #16063 | Node 24.9+. Top-level await throws `ERR_REQUIRE_ASYNC_MODULE`, as in Node. |
| Lead | Automocks and `__mocks__` for ESM | 30.5 | #16391 | Node 24.9+. Graphs with top-level await still throw. |
| Lead | `.js` files with ESM syntax load as ESM without `"type": "module"` | 30.4, 30.5, 31 | #16050, #16078, #16152, #16776 | 31 decides the same way as Node, so files where top-level await is the only ESM syntax work too |
| Short | Import attributes | 30.4, 31 | #16127, #16631 | 31 requires `with {type: 'json'}`, as Node does |
| Short | `module-sync` export condition | 30.5 | #16336 | Packages load the same file as in Node |
| Short | CJS and ESM interop matches Node | 30.4.1, 30.5 | #16143, #16367, #16277 | `module.exports` is always the default export. This can break code that relied on `__esModule` unwrapping (#16144). |
| Short | `import.meta.main`, `import.meta.resolve` for builtins and in `data:` URIs | 30.5 | #16367, #16341, #16368 |  |
| Short | A resolver can be an ES module | 30.5 | #16332 |  |
| Lead | Large graphs with top-level await load much faster | 31 | #16737 | Node 24.9+. 3,063 modules: 2150 to 203 ms, against 230 ms in Node. The order matches Node too. Breaking. |
| Lead | Test files start faster with `--experimental-vm-modules` | 31 | #16816 | By @bmish. Jest's own modules are compiled once per worker. 30 small ESM test files: 677 to 348 ms in band, 400 to 292 ms with 4 workers. About 11 ms per test file, so slower tests gain a smaller share. |
| Short | `snapshotResolver` can be an ES module, without the flag | 31 | #16402 | By @soltonigiri. Serializers still load in the sandbox and need the flag. Breaking for `buildSnapshotResolver`. |
| Short | CommonJS files imported by many ES modules are checked once | 31 | #16763 | 300 ES modules that each import `lodash.js`: 0.41 to 0.12 s |
| Short | Failed imports have Node's error codes | 31 | #16721 | `ERR_MODULE_NOT_FOUND` and two more. Percent-encoded paths work too. Breaking. |
| Lead | `.mts` is always ESM, `.cts` always CommonJS | 31 | #16636 | Yours. As in Node, so type-stripped `.mts` files need no extra config. Breaking. |

### Bugs that are gone

| Bug | Fixed in | PR |
| --- | --- | --- |
| Concurrent imports could deadlock or evaluate a module twice | 30.4 | #16050 |
| `jest.mock` in an ES module threw `require is not defined` (#15208) | 31 | #16958. It still does not mock ES modules, so say that next to it: the test now loads the real module. |
| A CommonJS dependency could not require an ES module that the graph also imports, such as `minimatch` 11: `ERR_REQUIRE_CYCLE_MODULE` (#16975) | 31 | #16976, by @krishna-bairagi. The reporter calls it a regression in 30.5, so it is not a gain over 30.4. |
| A dependency shared by overlapping graphs ran twice | 30.5 | #16375 |
| `require()` returned a module whose evaluation had failed | 30.5 | #16364 |
| CommonJS modules that re-export each other overflowed the stack when imported | 30.5 | #16363 |
| Mocks from `jest.isolateModules` outlived the block | 30.5 | #16365 |
| An async `unstable_mockModule` factory ran twice, and crashed the worker if it rejected | 30.5 | #16389 |
| `unstable_mockModule` was ignored when the mocked file was `require()`d | 30.5 | #16389 |
| Virtual `unstable_mockModule` mocks were ignored | 30.4 | #16081 |
| `import()` after the environment was torn down gave no error | 30.4 | #16080 |
| `ERR_REQUIRE_ESM` did not mention `--experimental-vm-modules` | 31 | #16573 |
| A module imported only by a `.wasm` file failed to load, or was read before it ran | 31 | #16719 |
| CommonJS dependencies of an ESM graph ran in the wrong order | 31 | #16720 |
| A CommonJS module that throws ran again on every `import` | 31 | #16720 |
| Graphs with top-level await ran in the wrong order | 31 | #16737 |
| Two concurrent `import()`s failed when they shared a graph with top-level await (#16393) | 31 | #16737 |
| `require()` of an already imported module with top-level await did not throw | 31 | #16752 |
| `require()` of a file with ESM syntax blamed the wrong file, or gave an error without a code | 31 | #16810, #16812 |
| `moduleNameMapper` was applied twice to CommonJS files imported from ESM | 31 | #16811 |
| Packages without a `package.json` got the `"type"` of the project, so they failed to load | 31 | #16885 |

For the post, pick three or four and link to the changelog for the rest.

### Be honest about

- `--experimental-vm-modules` is still needed, and `jest.unstable_mockModule` is still unstable.
- `jest.mock` does not work for ESM (#10025, 188 👍). It is the biggest gap and belongs under "What's next".
- ESM can still leak memory (#14605). You traced one cause to Node: nodejs/node#63186.
- The remaining differences from Node are listed on the ECMAScript Modules page. Link to it.

## Leave out

- `moduleNameMapper` matching both `fs` and `node:fs`. It is in the 30.5.0 release notes (#16390), but 30.5.1 reverted it (#16417).
- `__esModule` unwrapping for CJS imported from ESM. Added in 30.4.0 (#16050), removed in 30.4.1 (#16143).
- `haste.backend`. Added and reverted before any release (#16184, #16186).

## Jest 31

### Breaking changes

| Status | Change | PR | In the post? |
| --- | --- | --- | --- |
| ✅ | Node 18, 20 and 25 dropped: `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` | #16628 | Yes |
| ✅ | TypeScript 5.7 or newer | #16628 | Yes |
| ✅ | JSON imports need `with {type: 'json'}` under native ESM | #16631 | Yes. Jest 30 warned. |
| ✅ | `toMatchObject` compares regular expressions, `URL`, `Blob` and `File` | #16563, #16701 | Yes, as "tests that passed by mistake can now fail". An expected regular expression used to match everything. By @gjreddy and you. |
| ✅ | `toEqual` and others compare `Blob` and `File` by metadata | #16670 | Same paragraph. By @seongwon030. |
| ✅ | `objectContaining`, `arrayContaining` and `arrayOf` compare `Set`, `Map` and other iterables | #16512 | Same paragraph. By @SwastikTripathi. |
| ✅ | `toHaveProperty` compares properties of primitives | #16729 | Same paragraph. By @osfv. |
| ✅ | `.rejects.toThrow` accepts any rejected value | #16163 | Same paragraph, for `.rejects.not.toThrow()`. By @joshkel. |
| ✅ | `expect.assertions` counts per concurrent test | #16340 | One line. By @arronKler. |
| ✅ | Mocks of paths that `moduleNameMapper` sends to one file are separate | #16775 | Yes, since it can stop a mock from applying |
| ✅ | `require()` in jsdom uses the `browser` export condition, not `node` | #16490 | Yes. Can load a different build of a dependency. By @Kesavamoorthig06. |
| ✅ | Invalid options are errors: `coverageThreshold`, `coverageProvider`, `maxWorkers`, `shard`, `testFailureExitCode`, `workerIdleMemoryLimit`, unreadable CLI values, unknown `--selectProjects` names | #16836, #16868, #16832, #16847, #16837, #16830 | One line for all of them, linking to the feature. By @bmish. |
| ✅ | Unknown `useFakeTimers` options and `expect.assertions()` without a count throw | #16840, #16841 | Same line |
| ✅ | Broken snapshot files fail the test file | #16845 | Same line |
| ✅ | `--onlyChanged` fails outside a repository | #16838 | Same line |
| ✅ | An invalid test path pattern fails the run | #16844 | Yes, it is common: `jest '**/*.test.js'` ran every test before. The guide shows `--testMatch`. By @bmish. |
| ✅ | Yarn PnP virtual paths are merged in coverage | #16952 | One line, since thresholds can fail. By @leninworld. |
| ✅ | `jest.setTimeout()` applies inside tests and hooks | #16761 | One line, since a low value can now time out |
| ✅ | Assigning to an undeclared variable throws in strict mode, in the node environment | #16825 | Yes. It created a global before, except on Node 26. With jsdom 31 it is the other way round, so say "node environment". |
| ✅ | Assertions in `beforeAll` and `afterAll` no longer count for the next test | #16850 | One line, with `expect.assertions` for concurrent tests. By @bmish. |
| ✅ | `replaceMatchedToAsymmetricMatcher` loses two parameters | #16908 | Guide only |
| ✅ | `buildSnapshotResolver` takes no custom loader, `SnapshotState.clear()` needs a test identity | #16402, #16884 | Guide only |
| ✅ | Failed ESM imports have Node's error codes, and paths are percent-decoded | #16721 | One line, in the ESM section |
| ✅ | A CommonJS module that throws on `import` runs once | #16720 | One line, in the ESM section |
| ✅ | `ci` in the config file is read, and `undefined` keeps the default | #16710 | One line |
| ✅ | Files are found with the Node `fs` APIs by default | #16726 | One line. Only changes configs that set `haste`. |
| ✅ | `babel` coverage includes more files | #16724 | One line, since thresholds can fail |
| ✅ | Boxed primitives, `ArrayBuffer`, `DataView`, `SharedArrayBuffer` and the BigInt and Float16 typed arrays print their content | #16409, #16589, #16771 | One line: some snapshots need updating. By @giaBaoJS, @Cynnamoroll and @Ultranmus. |
| ✅ | `%` inside values in `.each` titles is kept | #16559 | Guide only. By @gjreddy. |
| ✅ | `testTimeout` in a project config is applied | #16513 | One line. By @b84330808. |
| ✅ | `.resolves` and `.rejects` failures have a `cause` | #16484 | One line here, the feature goes above |
| ✅ | A dot after a `$variable` in `.each` titles is kept | #16643 | Guide only. By @kjhq. |
| ✅ | Dotted column names in `.each` titles win over nested values | #16948 | Guide only. By @devshashwat. |
| ✅ | Internal types are no longer importable | #16604 | Guide only. By @imssurya. |
| ✅ | Custom resolvers no longer see Jest's own modules | #16656 | One line |
| ✅ | `coverageMap` is ready before `onRunComplete` | #16431 | One line, for reporter authors. By @soltonigiri. |
| ✅ | 1-indexed columns, `getCallsite` removed | #16632 | Guide only |
| 🟡 draft | Babel is no longer the default transform | #16637 | Yes, the main story if it lands |
| 🟡 draft | `coverageProvider` defaults to `v8` | #16638 | Yes, together with #16637 |
| 🟡 draft | `globalsCleanup` defaults to `on` | #16633 | Yes. Jest 30's post announced it. |
| ✅ | `.mts` is always ESM, `.cts` always CommonJS | #16636 | Yes, one or two sentences |
| ✅ | `jest-environment-jsdom` uses jsdom 31 | #16746 | Yes. From 26, so a big jump. CSS output in snapshots can change. |
| 🟡 draft | `@babel/core` is a peer dependency | #16733 | Yes, with #16637. Lets Babel 8 projects use their own version. |
| ✅ | Graphs with top-level await run CommonJS dependencies first | #16737 | One line, in the ESM section |
| 🟡 | `--projects` reads the global config from the cwd | #16414 | One line. Has conflicts. |
| 🟡 draft | Each test gets its own snapshot keys | #16349 | One line. Some snapshots of tests with duplicate names or hints need updating. |
| ✅ | Snapshot hints must be strings | #16634 | Guide only |
| ✅ | `DescribeBlock.tests` removed | #16635 | Guide only |
| ✅ | `beforeEach` and `afterEach` run for `test.concurrent` | #16785 | Yes, in the features |
| ✅ | TypeScript configs: built-in `ts-node` and `esbuild-register` loaders removed | #16854 | Yes, in the features |
| ✅ | `process.exit(0)` in a test fails the run | #16835 | Yes, with the other runs that passed by mistake |
| ✅ | `--ci=1` and other invalid boolean values are errors, and `--bail=2` reads the number | #16851, #16852 | Same line. By @bmish. |
| ✅ | Inline snapshots need Prettier 3 | #16834 | Yes, one line |
| ✅ | `jest.mock` under a condition acts the same with and without braces | #16961, #17020 | One line. The whole statement is hoisted, or the plugin throws. |
| ✅ | V8 coverage: type-only files have no statements, and `setupFiles` count | #17002, #17019 | One line, since thresholds can fail. Goes with #16638. |
| ✅ | `sandboxInjectedGlobals` removed | #17026 | One line, next to the faster globals, which make it pointless |
| ✅ | Functions in `testEnvironmentOptions` throw when tests run in workers | #16910 | Guide only |
| ✅ | Repeated index placeholders in `.each` titles are all replaced | #16865 | Guide only |
| ✅ | `modulePathIgnorePatterns` match files only | #17011 | Guide only |
| ✅ | `scheduleTests` returns on `bail`, and custom haste maps need `end()` | #17023, #17021 | Guide only |
| ✅ | `test.fn` and `hook.fn` are cleared after their block | #17012 | Guide only |
| ✅ | `mockReset` and friends return to the initial implementation | #16984 | Yes, in the features. A spy can run the original method after a reset. |
| ✅ | `URLSearchParams`, `FormData` and `Headers` snapshots change | #16894 | Yes, with the other snapshot changes |
| ✅ | Wrong option types in presets, and more than one changed files option, are errors | #16901, #16892 | Same line as the other invalid options |
| ✅ | An error in a custom reporter fails the run when tests run in workers | #17066 | One line, for reporter authors |

### Other changes

Features, performance and ESM changes are in the tables above.

| Status | Change | PR | In the post? |
| --- | --- | --- | --- |
| ✅ | Cross-realm errors are recognised in `equals` and `toThrow` | #16608 | One line. By @joshkel and @muhammadmobi. |
| ✅ | No blocked install script warning on npm 12 | #16527 | One line. By @JounQin. |
| ✅ | `process.exitCode` stays inside the test file | #16610 | Maybe |
| ✅ | Watch mode misses fewer changes: during startup, in moved or deleted directories, and while watchman is disconnected | #16725, #16717, #16718, #16747 | One line, next to #16562 and `@parcel/watcher` |
| ✅ | Reporters get intact failure details from workers | #16777 | One line, for reporter authors. Errors arrived as `{}`. `Map`, `Set` and `Date` values are kept too. |
| ✅ | Test output is no longer lost or garbled | #16755 | One line: output with `--forceExit`, and emoji in the failure summary |
| ✅ | Watch mode runs once when a file belongs to several projects | #16759 | One line, next to the other watch fixes |
| ✅ | `spyOn` types work with overloaded methods | #16191 | One line. By @ahnpnl. |
| ✅ | `toMatchObject` ignores extra array properties, such as those of a regex match | #16907 | One line (#8475) |
| ✅ | An `expect` that runs after its test file ended gets a clear error | #16824 | One line, with `globalsCleanup`. By @bmish. |
| ✅ | Editing a custom transformer clears its cached output | #16616 | One line. By @wangentong50-cmyk. |
| ✅ | Errors in the published types fixed | #16889 | No |
| ✅ | Project folders with brackets or parentheses in the path work | #16686, #16728, #16742, #16743 | One line. By @osfv. |
| ✅ | Unhandled rejections are named in failures, with the original reason | #16596 | One line, in "Better failures". By @Cynnamoroll. |
| ✅ | `workerThreads` no longer crashes or drops functions from errors | #16445 | No. By @benjaminkincses. |
| ✅ | Project-level `collectCoverageFrom` finds untested files | #16359 | No. By @webdevsamran. |
| ✅ | Slow regular expressions removed | #16675, #16677 | No |
| ✅ | `.not.toHaveBeenCalledWith` prints the right arguments | #16426 | No. By @giaBaoJS, landed instead of #16689. |
| ✅ | Smaller fixes | #16241, #16418, #16429, #16453, #16464, #16471, #16481, #16493, #16531, #16532, #16535, #16551, #16581, #16590, #16592, #16619, #16622, #16700, #16702, #16722, #16727, #16734, #16735, #16745, #16748, #16533, #16580, #16586, #16645, #16754, #16756, #16757, #16758, #16772, #16773, #16774, #16779, #16780, #16781, #16786, #16789, #16792, #16762, #16778, #16793, #16842, #16843, #16848, #16849, #16578, #16809, #16822, #16864, #16874, #16881, #16886, #16890, #16893, #16915, #16917, #16919, #16925, #16930, #16934, #16936 | No |
| ✅ | V8 coverage: one bad file no longer loses the report, and type-only files are not uncovered | #16666, #16699 | One line, with the coverage default if #16638 lands |
| ✅ | Hoisting of `jest.mock` keeps exports and comments, and no longer crashes on variables declared together, and works in more places | #16963, #16966, #16587, #16962, #16964, #16965 | One line. #16587 by @Sakibpedia. |
| ✅ | `--preserve-symlinks` works in transformer and module paths | #16950 | One line |
| ✅ | Messages inside `console.group()` keep their shape | #16955 | One line. By @iskhakovzak. |
| ✅ | `watch` and `watchAll` work from the config file | #17022 | One line |
| ✅ | `--bail` stops workers before it reports coverage, and runs reporters once | #16784 | One line. By @osfv. |
| ✅ | V8 coverage leaves out code from outside the sandbox | #17018 | One line, with the coverage default if #16638 lands |
| ✅ | More small fixes | #16672, #16932, #16933, #16957, #16790, #16871, #16898, #16923, #16954, #17028, #17030, #17031, #17034, #17035, #17036, #17048, #17052, #17059, #17060, #17061, #17062, #17063, #17064, #17065, #17067, #17068, #17069, #17072, #17078 | No |
| ✅ | Watch mode: names and paths with special characters match, and related files are cleared | #17058, #17057, #17056 | One line, next to the other watch fixes |
| ✅ | `toMatchSnapshot` keeps every asymmetric matcher in arrays | #17024 | One line. By @nzanco. |
| ✅ | Hooks for custom runners, such as options per test file | #17071 | One line, for runner authors |
| ✅ | `module.registerHooks()` replaces `pirates` | #16703 | No |
| ✅ | `yargs` v18 | #16696 | No |

## Candidates for 31

My suggestions, with the three themes first. CI state and conflicts are as of the last check.

### Top priority

#17007, `--saveShard` and `--mergeShards`. You want it highlighted in the post. It is a draft and has conflicts. The groundwork, raw coverage that can be saved and merged, landed in #17025. It is not breaking, but landing it before 31 gives the release its headline feature. It also closes #16372.

### Performance and memory

| PR | Why |
| --- | --- |
| #17047 | By @bmish. Workers no longer keep inline source maps in memory. In a large React suite: 16% less peak memory, and about 1.5% less time. **A strong number from a real project.** |
| #17087 | By @bmish. The summary shows where the time went in runs of 5 seconds or more: `import 52%, transform 23%, tests 15%`. Good for the post, since it helps readers speed up their own tests. |
| #17092 | By @bmish. `--logImportDurations` lists the slowest imports, which points at barrel files. Goes with #17087. |

### Native ESM

| PR | Why |
| --- | --- |
| #16876 (#11644) | `moduleNameMapper` for `globalSetup`, `globalTeardown` and test environments, for CommonJS and ESM. By @wtfmangs. |
| #16540 (#16539) | Concurrent imports of an async ESM mock run its factory twice and get different modules. You said only nits are left, but it has conflicts. |
| #16463 (#12580) | `import.meta` in `globalSetup` and `globalTeardown`. By @snmsoodan. You asked for changes on 24 December. Has conflicts, and #16703 changed how these files load, so it may need rework. |

### Needs a major, or goes with one that does

| Candidate | Why now | State |
| --- | --- | --- |
| #16637, #16638, #16633 | The three default changes that are left. Landing them early gives them time in the `next` prereleases. | Yours, no failing tests. All drafts. #16636 has landed. |
| #16733 `@babel/core` as a peer dependency | Goes with #16637 and helps Babel 8 projects. | Yours, draft, only codecov fails |
| #16859 remove `babel-preset-current-node-syntax` (#15152) | 15 fewer peer warnings with Babel 8 and 16 fewer packages. Needs Babel 7.27. Goes with #16637 and #16733. | By @bmish, no failing CI |
| #16904 inline snapshots without `synckit` | Inline snapshots use 21 to 28% less CPU time. #16834, which it builds on, has landed. | By @bmish, no failing tests |
| #16833 drop generator tests | `async` replaced them. Removes `co`. | By @bmish, only codecov fails |
| #17038 `test.only` overrides `describe.skip` | Today `describe.only` in a skipped block runs without its hooks, and `test.only` there is ignored. | By @osfv. You said it is what you had in mind, and asked for changes. |
| #16971 `nextTick` and `queueMicrotask` stay real with fake timers (#10221) | Tests that await `undici`, `fastify` or `readable-stream` hang today. A strong fix for a very common problem. None of about 9,200 tests in a private monorepo failed. | By @bmish, stacked on #16970, no failing CI |
| #16972 `clearMocks` on by default (#10242) | Tests no longer see calls from earlier tests. You were in favor if the release notes call it out. None of about 10,400 tests in a private monorepo failed. | By @bmish, no failing CI |
| #16983 fake timers end with the test that turned them on | One failure no longer makes later tests hang. None of 7,507 tests in a private monorepo broke. | By @bmish, ready for review |
| #16946 `mockResolver` (#2726) | Manual mocks outside `__mocks__`, such as `user.mock.js` next to `user.js`. A good feature for the post, but it could go in a minor. | By @imharjot. You asked for changes. |
| Replace `babel-plugin-istanbul` (#16486) | Would remove 44 of 222 packages and the `glob` warning on every install. | @bmish closed #16877. You suggested a separate package, or asking Istanbul for a minimal plugin. Not for 31 unless that happens. |
| #16906 remove `jest-jasmine2`, or #16897 deprecate it | Only one can land. | Drafts by @bmish. **Needs your decision.** I would deprecate it in 31, because the Jest 28 post said it was still maintained, so users should get a warning first. |
| #16896 deprecate legacy fake timers | For removal in 32. | By @bmish |
| #16880 remove `jest-phabricator`, #16882 remove `errorOnDeprecated` | Phabricator is unmaintained, and the option does nothing with the default runner. | By @bmish |
| #17089, #17088 `--onlyChanged` runs tests for deleted files and changed setup files (#11774) | Both can leave CI green today while a full run fails. | By @bmish, new |
| #17085 exit when open handles keep Jest running | Jest waits forever today when tests run in the main process, so CI hangs until it times out. Exits 10 seconds after the warning. | By @bmish, new |
| #17079 ignore when a `File` was created | Identical files are only equal on Node 24 if they were made in the same millisecond. Goes with #16670. | By @bmish, new |
| #16900 `jest.retryTimes()` per `describe`, #16899 skip setup after a failed `beforeAll` | Changes which tests are retried and which hooks run. | By @bmish |
| #16425 `@jest-environment` below other comments (#12573) | Files whose pragma is ignored today would change environment. | By @irfanfandi, no failing CI. You said it looks good, but want it marked breaking, in the guide, and an error for two pragmas. |
| #16349, #16414 | Already marked as breaking | Yours. Both have conflicts. |

### Assertions that pass when they should fail

Each of these is a bug fix that will turn some green tests red, so a major is the right place. #16512, #16563, #16670, #16701, #16729 and #16163 have landed, so the post gets a "stricter equality" paragraph. These would complete it.

| Bug | PRs | Suggestion |
| --- | --- | --- |
| Any two `ArrayBuffer`s or `DataView`s are equal, except in `toStrictEqual` | #16731 | Take it. By @gjreddy. The conflicts are gone, and no CI fails. Easy to explain in the post. |
| One `Set` value can match several (#16546) | #16547 | Not as it is. From reading the diff, it matches greedily, so `new Set([{a: 1}, 2])` would stop equalling `new Set([expect.anything(), {a: 1}])`. A comment on the issue has a version that avoids this. Has conflicts. |
| `toMatchObject` accepts different dates and errors from another realm (#16916) | #16918 | By @osfv, new |
| Boxed primitives always match in `toMatchObject` | #16926 | By @Ultranmus. You said the code looks good, small things left. |
| One item can satisfy several in `arrayContaining` (#16927) | #16928 | By @AdityaPagare619. Breaking. Your comments are answered, needs another look. |
| A test with a missing `await` before `expect(…).rejects` passes | #16829 | Take it. By @bmish. The test fails and points at the assertion. **Best new feature candidate**, with a good before and after for the post. You want it in 31, and asked for changes to code that goes on after its test. |

### Runs that pass when they should fail

By @bmish, all breaking. Seventeen PRs of this kind have landed and are a feature in the post now. These are the ones still open. None of their tests fail.

| What | PRs |
| --- | --- |
| Unknown options such as `--coverageThreshol=…` are ignored | #16846 |
| `.only` in CI skips the other tests of a file | #16985. Adds `forbidOnly`, on with `--ci`. Playwright has the same option. |
| Files that cannot be processed are left out of coverage | #16831 |
| Invalid timeouts become 1 ms | #16839 |
| `--runTestsByPath` without a path runs every test | #16872 |
| `--outputFile` without `--json` writes nothing | #16891 |

### Coverage, before V8 becomes the default

#16452, #16666 and #16699 have landed, and so have #17002, #17018 and #17019. Nothing I know of is left before #16638.

### Can go in a minor

| PR or issue | Notes |
| --- | --- |
| #16704 (#11698, 109 👍) | Brings back a global `fail()`. By @RamiNoodle733. Needs your decision, since you were against more globals in 2020. A good feature for the post if you want it. Has conflicts. |
| #16460 | Fake `node:timers/promises`. By @snmsoodan. Good feature for the post. CI passes now, and it is marked as breaking, so it should go in 31. |
| #16516 | Test progress next to `RUNS` (#14836). By @gjreddy. Visible to everyone, a good feature for the post. The conflicts are gone and no CI fails. |
| #16543 | Better messages for custom matchers. By @plum117. @plum117 says it is ready for another look. |
| #16751 | Yours, draft. Watch mode in nested projects with watchman. Nothing for the post. |
| #16940 (#10419) | `resetAllMocks()` keeps the implementations from manual mocks. By @benjaminkincses. It changes behavior, so it probably belongs in the major. #16984 has landed, and this one has conflicts now. |
| #16953 (#16134) | `willRetry` for reporters. By @he-tai. |
| #16970 | `toFake` for fake timers: `useFakeTimers({toFake: ['Date']})`. By @bmish. A good feature for the post, and #16971 needs it. |
| #17070 | `loadConfig`, yours. Gives tools a config with its preset applied. With #17023, #17053 and #17071 it looks like the start of a programmatic API. A feature for the post if more of it lands. |
| #17050 | "Cannot find module" says why an installed package cannot be resolved, such as a missing `exports` entry. By @bmish. Helps with ESM-only packages. Goes under "Better failures". |
| #17077 | Names the tests that were running when a worker died. By @bmish. Goes under "Better failures". |
| #17084 | Workers exit when the main process is killed. By @bmish. |
| #16973 | Timeout errors mention fake timers. By @bmish. Goes under "Better failures". |
| #16937 | Removes `yargs` and 10 other packages. By @bmish. Breaking, so for 31. Back to draft, with conflicts. |
| #17042 (#5274) | V8 coverage of child processes and worker threads. By @A-RYAN-1. A good feature for the post if it lands. You like the approach, and asked for changes. |
| #17039 (#8810) | Custom reporters go through `transform`. By @leninworld. Breaking. |
| #16529 | `glob` advisory, 11 👍. What is left comes through `babel-plugin-istanbul`. #16877 would have fixed it, but is closed. |

### Not for 31

- ESM `jest.mock` (#10025, 188 👍) and #10976. The biggest gap in the ESM story, but it needs design work. See "Be honest about" above.
- #16570 (#16523), files kept in memory with `--runInBand` on Node 24 and newer. You closed it: it is a V8 bug that Node 26.14 fixes. Mention that in the post if memory on Node 24 comes up.
- #5913 looks partly fixed by #16656. #16449 covers the test environment part.

## Before publishing

- [ ] Confirm which default changes made it in, then pick the title
- [ ] Get before and after numbers from a real project for 29, 30 and 31, like the table in the Jest 30 post
- [ ] **Most important:** measure the performance work together on a real project. Most numbers above are from one PR at a time, and many are microbenchmarks.
- [ ] Document the agent reporter, or drop it from the post
- [ ] Generate the contributor list from GitHub, including first-time contributors since 30.0
- [ ] Check every snippet against the release candidate
- [ ] Choose the authors

## Log

- 2026-12-24: First version. Covers the 361 PRs merged since 30.0.0 and all open PRs.
- 2026-12-24: Refocused on features, performance and native ESM. #16418, #16426, #16429, #16493 and #16531 landed.
- 2026-12-25: 30 PRs landed, not counting Renovate. New for the post: #16477, #16506, #16484, #16562 and stricter `toMatchObject`. New candidates: #16705 and #16704.
- 2026-12-26: 53 PRs landed, 26 of them yours. New for the post: faster files with many tests, several memory leaks, cheaper `moduleNameMapper`, ESM order and error codes, and more matchers that no longer pass by mistake. New candidates: #16737, #16746, #16733 and #16731.
- 2026-12-27: 59 commits landed, not counting Renovate. New for the post: large ESM graphs with top-level await, faster matchers, faster `console.log`, fewer idle workers, separate mocks for mapped paths and safer `test.concurrent`. New candidates: #16816, #16785, #16814 and #16821.
- 2026-12-28: 22 PRs landed. New for the post: faster ESM test files, faster Babel coverage, faster startup and exit, ESM snapshot resolvers and the `browser` condition in jsdom. New candidates: #16825, #16829, #16826, #16859 and a group of PRs for runs that pass when they should fail.
- 2026-12-29: 28 PRs landed, not counting Renovate. New for the post: errors for invalid options, `jest.setTimeout()` inside tests, and fewer dependencies. New candidates: #16877, #16854, #16894 and the `jest-jasmine2` decision.
- 2026-12-30: 31 PRs landed. New for the post: ordinary global object in the node environment, jsdom 31, less memory for V8 coverage and one file index for projects that share a root. New candidates: #16947, #16951, #16946 and #16937.
- 2026-12-30: Added #17007, merging shards, as the top feature if it lands.
- 2026-12-30: Gave performance as much weight as features, and grouped it by what readers notice. #16947 and #16951 landed.
- 2026-12-31: 33 commits landed, most of them benchmarks, tests and small fixes. New for the post: invalid test path patterns fail, and hoisting fixes for `jest.mock`. New candidates: #16971, #16984, #16972, #16970, #16985, #16986 and #16990.
- 2027-01-01: 70 commits landed, 44 of them yours. New for the post: hooks for `test.concurrent`, TypeScript configs with any loader, `.mts` as ESM, memory of finished `describe` blocks and faster `expect()`. New candidates: #17042 and #17038. #16877 is closed.
- 2027-01-02: 36 commits landed, 25 of them yours. New for the post: `mockReset`, flaky tests in the summary, and entries in `FormData` snapshots. New candidates: #17047, #17087, #17092, #17089, #17088, #17085 and #17070.
