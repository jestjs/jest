# Jest 31 blog post: plan and tracker

Working notes, not published. Delete this file when the post ships.

**Last checked:** 2026-12-26 (`main` at `d7823ceef`)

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

Three themes, in this order of weight: **features**, **performance** and **native ESM**, with ESM bug fixes counted as part of the ESM story. Everything else is kept short or left to the upgrade guide.

Each theme covers 30.1 to 30.5 and 31 together. Readers care about what they get, not which minor it came in, but each item says which version it needs.

Title ideas:

- Jest 31: Faster, and Closer to Node
- Jest 31: Native ESM Grows Up
- Jest 31: New Defaults, Less Babel (only if #16637 and #16638 land)

## Outline

1. **Intro.** Most people missed the 30.x minors, so this post covers them too. Install command and upgrade guide.
2. **Breaking changes.** A short list: Node, TypeScript, JSON imports, stricter matchers, and the defaults that land. Link to the guide.
3. **Features**
   - `whenCalledWith`
   - TypeScript without a transformer
   - Retrying a whole `describe`
   - Fake timers: `Temporal` and tick modes
   - Better failures: `AggregateError` and `cause`
   - A short list: `defineConfig`, `--collectTests`, the agent reporter
4. **Performance and memory**
   - The "Jest 30 is slower than 29" fixes
   - Files with many tests: less work per test
   - Less work per test file: file reads, resolution, `require`, lazy Babel, watchman
   - Memory: failed test files, leaked handles, source maps, V8 coverage, globals cleanup
5. **Native ESM**
   - Where it stands: still needs `--experimental-vm-modules`, best on Node 24.9+
   - `require(esm)`
   - Automocks and `__mocks__`
   - Matches Node: import attributes, `import.meta`, `module-sync`, module format
   - Bugs that are gone
   - What is still missing: `jest.mock` for ESM
6. **What's next** and **thanks**

## Features

| Weight | Item | Since | PRs | Notes |
| --- | --- | --- | --- | --- |
| Lead | `mockFn.whenCalledWith(...args)` | 30.5 | #16053 | By @timkindberg. Asked for in #6180 and #13811. The snippet in the 30.5.0 release notes can be reused. |
| Lead | TypeScript type stripping | 30.5.2 | #16421 | Used when no transformer claims the file. No `.tsx`, `enum`, `namespace` or parameter properties. Sets up #16637. |
| Lead | Describe-level retries | 30.5 | #16322 | By @soltonigiri. `jest.retryTimes(3, {entireDescribe: true})`. |
| Lead | `Temporal` in fake timers | 30.4 | #16128, #16131 | `Temporal.Now.*` is faked, and durations and instants are accepted. Regression in 30.5: see #16504. |
| Short | `AggregateError` and nested `cause` in failures | 30.5 | #16316 | By @aojunhao123. The PR has good before and after output. |
| Short | `.resolves` and `.rejects` failures show the original error | 31 | #16484 | By @eduardorittner. Same section as `AggregateError`. The PR has before and after output. |
| Short | Watch mode reruns when a file changes during a run | 31 | #16562 | By @bardrop. Before, the change was not tested until the next one. |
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

| Weight | Item | Since | PRs | Number to quote |
| --- | --- | --- | --- | --- |
| Lead | A worker on Node 22 no longer slows down with every test file | 31 | #16553 | By @maschwenk. 400 files with `-i`: 10.3 s to 4.9 s on Node 22. Explains part of #15718, "Jest 30 slower than 29". |
| Lead | Modules are not read from disk again for every test file | 31 | #16477 | By @danielnc. A CI run with 162 test files went from 572 s to 465 s (measured by @bodia-uz in #16524, the same fix). Sentry saw savings too. |
| Lead | V8 coverage no longer keeps every test file's code in memory | 31 | #16647 | After 15 files on Node 22: 250 MB to 37 MB |
| Lead | Files with many tests run faster | 31 | #16713, #16715 | 50,000 empty tests in one file: 2420 to 1750 ms from #16713, and 2370 to 1718 ms from #16715. Measured one at a time, so measure both together before quoting. |
| Lead | Failed test files no longer stay in memory with `--runInBand` | 31 | #16738, #16714, #16712, #16741 | By @bmish and you. 8 failing files that each hold a 40 MB array: 339 MB to 62 MB. Covers failed tests, files that fail to load, and `jest-jasmine2`. |
| Lead | Open sockets and timers no longer keep a test file in memory | 31 | #16732, #16705 | By @bmish. Fixes regressions from 30.5, so do not present them as gains over 30.4. A private monorepo suite ended at 415 MB instead of 739 MB with #16732. |
| Short | `moduleNameMapper` is cheaper | 31 | #16736, #16708 | #16736 by @bmish. 40 test files with 400 modules each and every import mapped: 0.94 s to 0.70 s. Real suites gained 0 to 4% CPU. |
| Short | Reading `error.stack` is faster | 31 | #16706 | Inside a test: 102 to 15 µs. Helps libraries that create errors while they load. |
| Short | Jest's own modules are read once per worker | 31 | #16707 | The reads were 5.5% of a profiled run |
| Short | No walk through `node_modules` when finding files | 31 | #16744, #16716 | #16744 by @osfv. No timing in either PR, only fewer directory reads. |
| List | Smaller allocations | 31 | #16709, #16711, #16723 | About 1.2 KB less memory per loaded CommonJS module |
| Short | Copying Babel coverage is faster | 31 | #16506 | By @zaqqaz. Synthetic project, 200 test files with 3,000 modules each: about 45 s to 33 s. |
| Short | VCS roots are looked up once in watch mode | 31 | #16434 | By @Sanjays2402. Helps `--onlyChanged` with many projects. |
| Lead | Module resolution | 30.5 | #16371, #16373 | 6900 to 2044 ns per warm resolution (microbenchmark on this repo) |
| Short | `source-map-support` replaced | 30.5 | #16327 | Fixes a leak that kept every finished test file's sandbox in memory |
| Short | Lazy Babel in `jest-snapshot` | 30.5 | #16387 | About 200 fewer modules in every test process |
| Short | No watchman processes on warm runs | 30.5 | #16386 | 16 spawns to 0 in this repo, about 330 ms of an 800 ms run |
| Short | Less work per `require` | 30.5 | #16376 |  |
| Short | Globals cleanup covers plain objects, arrays, class instances and functions | 31 | #16691 | Goes with the new default, #16633 |
| Open | Release overwritten globals | 31? | #16612 |  |

## Native ESM

### New capabilities

| Weight | Item | Since | PRs | Notes |
| --- | --- | --- | --- | --- |
| Lead | `require(esm)` | 30.4 | #16074, #16062, #16063 | Node 24.9+. Top-level await throws `ERR_REQUIRE_ASYNC_MODULE`, as in Node. |
| Lead | Automocks and `__mocks__` for ESM | 30.5 | #16391 | Node 24.9+. Graphs with top-level await still throw. |
| Lead | `.js` files with ESM syntax load as ESM without `"type": "module"` | 30.4, 30.5 | #16050, #16078, #16152 |  |
| Short | Import attributes | 30.4, 31 | #16127, #16631 | 31 requires `with {type: 'json'}`, as Node does |
| Short | `module-sync` export condition | 30.5 | #16336 | Packages load the same file as in Node |
| Short | CJS and ESM interop matches Node | 30.4.1, 30.5 | #16143, #16367, #16277 | `module.exports` is always the default export. This can break code that relied on `__esModule` unwrapping (#16144). |
| Short | `import.meta.main`, `import.meta.resolve` for builtins and in `data:` URIs | 30.5 | #16367, #16341, #16368 |  |
| Short | A resolver can be an ES module | 30.5 | #16332 |  |
| Short | Failed imports have Node's error codes | 31 | #16721 | `ERR_MODULE_NOT_FOUND` and two more. Percent-encoded paths work too. Breaking. |
| Draft | `.mts` is always ESM, `.cts` always CommonJS | 31? | #16636 |  |

### Bugs that are gone

| Bug | Fixed in | PR |
| --- | --- | --- |
| Concurrent imports could deadlock or evaluate a module twice | 30.4 | #16050 |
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
| Graphs with top-level await ran in the wrong order, and were slow to load | 31? | #16737, open |
| `require()` of an already imported module with top-level await did not throw | 31? | #16752, open |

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
| ✅ | Failed ESM imports have Node's error codes, and paths are percent-decoded | #16721 | One line, in the ESM section |
| ✅ | A CommonJS module that throws on `import` runs once | #16720 | One line, in the ESM section |
| ✅ | `ci` in the config file is read, and `undefined` keeps the default | #16710 | One line |
| ✅ | Files are found with the Node `fs` APIs by default | #16726 | One line. Only changes configs that set `haste`. |
| ✅ | `babel` coverage includes more files | #16724 | One line, since thresholds can fail |
| ✅ | Boxed primitives, `ArrayBuffer` and `DataView` print their content | #16409, #16589 | One line: some snapshots need updating. By @giaBaoJS and @Cynnamoroll. |
| ✅ | `%` inside values in `.each` titles is kept | #16559 | Guide only. By @gjreddy. |
| ✅ | `testTimeout` in a project config is applied | #16513 | One line. By @b84330808. |
| ✅ | `.resolves` and `.rejects` failures have a `cause` | #16484 | One line here, the feature goes above |
| ✅ | A dot after a `$variable` in `.each` titles is kept | #16643 | Guide only. By @kjhq. |
| ✅ | Internal types are no longer importable | #16604 | Guide only. By @imssurya. |
| ✅ | Custom resolvers no longer see Jest's own modules | #16656 | One line |
| ✅ | `coverageMap` is ready before `onRunComplete` | #16431 | One line, for reporter authors. By @soltonigiri. |
| ✅ | 1-indexed columns, `getCallsite` removed | #16632 | Guide only |
| 🟡 draft | Babel is no longer the default transform | #16637 | Yes, the main story if it lands |
| 🟡 draft | `coverageProvider` defaults to `v8` | #16638 | Yes, together with #16637 |
| 🟡 draft | `globalsCleanup` defaults to `on` | #16633 | Yes. Jest 30's post announced it. |
| 🟡 draft | `.mts` is always ESM, `.cts` always CommonJS | #16636 | Yes, one or two sentences |
| 🟡 | `jest-environment-jsdom` uses jsdom 31 | #16746 | Yes. From 26, so a big jump. `window.matchMedia` exists, and the canvas peer is `@napi-rs/canvas`. |
| 🟡 draft | `@babel/core` is a peer dependency | #16733 | Yes, with #16637. Lets Babel 8 projects use their own version. |
| 🟡 | Graphs with top-level await run CommonJS dependencies first | #16737 | One line, in the ESM section |
| 🟡 | `--projects` reads the global config from the cwd | #16414 | One line. Has conflicts. |
| 🟡 draft | Each test gets its own snapshot keys | #16349 | One line. Some snapshots of tests with duplicate names or hints need updating. |
| 🟡 draft | Snapshot hints must be strings | #16634 | Guide only |
| 🟡 draft | `DescribeBlock.tests` removed | #16635 | Guide only |

### Other changes

Features, performance and ESM changes are in the tables above.

| Status | Change | PR | In the post? |
| --- | --- | --- | --- |
| ✅ | Cross-realm errors are recognised in `equals` and `toThrow` | #16608 | One line. By @joshkel and @muhammadmobi. |
| ✅ | No blocked install script warning on npm 12 | #16527 | One line. By @JounQin. |
| ✅ | `process.exitCode` stays inside the test file | #16610 | Maybe |
| ✅ | Watch mode misses fewer changes: during startup, and in moved or deleted directories | #16725, #16717, #16718 | One line, next to #16562 and `@parcel/watcher` |
| ✅ | Project folders with brackets or parentheses in the path work | #16686, #16728, #16742, #16743 | One line. By @osfv. |
| ✅ | Unhandled rejections are named in failures, with the original reason | #16596 | One line, in "Better failures". By @Cynnamoroll. |
| ✅ | `workerThreads` no longer crashes or drops functions from errors | #16445 | No. By @benjaminkincses. |
| ✅ | Project-level `collectCoverageFrom` finds untested files | #16359 | No. By @webdevsamran. |
| ✅ | Slow regular expressions removed | #16675, #16677 | No |
| ✅ | `.not.toHaveBeenCalledWith` prints the right arguments | #16426 | No. By @giaBaoJS, landed instead of #16689. |
| ✅ | Smaller fixes | #16241, #16418, #16429, #16453, #16464, #16471, #16481, #16493, #16531, #16532, #16535, #16551, #16581, #16590, #16592, #16619, #16622, #16700, #16702, #16722, #16727, #16734, #16735, #16745, #16748 | No |
| ✅ | V8 coverage: one bad file no longer loses the report, and type-only files are not uncovered | #16666, #16699 | One line, with the coverage default if #16638 lands |
| ✅ | `module.registerHooks()` replaces `pirates` | #16703 | No |
| ✅ | `yargs` v18 | #16696 | No |

## Candidates for 31

My suggestions, with the three themes first. CI state and conflicts are as of the last check.

### Performance and memory

| PR | Why |
| --- | --- |
| #16753 | Yours. Follow-up to #16732 that lowers its memory cost per test. No failing CI. |
| #16612 | Releases overwritten globals. You asked for it to wait until old Node versions were dropped, which is done. Has conflicts. |
| #16570 (#16523) | Test files stay in memory with `--runInBand` on Node 24+. Test jobs fail, so the approach needs a look. |

### Native ESM

| PR | Why |
| --- | --- |
| #16737 | Yours. Links graphs with top-level await before running them, so the order matches Node. A graph of 3,063 modules loads in 203 ms instead of 2150 ms. **Lead item for the ESM section if it lands**. Breaking, and only codecov fails. |
| #16752 | Yours. `require()` of a module with top-level await always throws, as in Node. No failing CI. |
| #16636 | Yours. Reads the format of `.mts` and `.cts` from the extension. |
| #16402 (#11167) | ESM `snapshotResolver` and `snapshotSerializers`, without the VM modules flag. By @soltonigiri. Your last review comments are addressed, needs a new review. Has conflicts now. Then close #12014. |
| #16394 (#16393) | Two concurrent `import()`s fail when they share a graph with top-level await. By @Chee7ah. You said it looks good, but asked them to sign the CLA and got no answer I could find. Has conflicts. |
| #16540 (#16539) | Concurrent imports of an async ESM mock run its factory twice and get different modules. Test jobs fail. |
| #16463 (#12580) | `import.meta` in `globalSetup` and `globalTeardown`. By @snmsoodan. You asked for changes on 24 December. Has conflicts, and #16703 changed how these files load, so it may need rework. |

### Needs a major, or goes with one that does

| Candidate | Why now | State |
| --- | --- | --- |
| #16637, #16638, #16633, #16636 | The four default changes. Landing them early gives them time in the `next` prereleases. | Yours, drafts, no failing CI |
| #16746 jsdom 31 (#16000) | jsdom 31 supports exactly the Node versions Jest 31 does, so this is the first release that can take it. | Yours, only codecov fails. Then close #16688, the Renovate PR. |
| #16733 `@babel/core` as a peer dependency | Goes with #16637 and helps Babel 8 projects. | Yours, draft, only codecov fails |
| #16163 `.rejects.toThrow` accepts what `.toThrow` accepts | You said in May it may have to wait for 31. | By @joshkel, not marked for 31. Has conflicts. |
| #16425 `@jest-environment` below other comments (#12573) | Files whose pragma is ignored today would change environment. | By @irfanfandi, waiting for review, has conflicts |
| #16349, #16414, #16634, #16635 | Already marked as breaking. #16635 also closes #9974. | Yours. #16349 and #16414 have conflicts. |

### Assertions that pass when they should fail

Each of these is a bug fix that will turn some green tests red, so a major is the right place. #16512, #16563, #16670, #16701 and #16729 have landed, so the post gets a "stricter equality" paragraph. These would complete it.

| Bug | PRs | Suggestion |
| --- | --- | --- |
| Any two `ArrayBuffer`s or `DataView`s are equal, except in `toStrictEqual` | #16731 | Take it. By @gjreddy, no failing CI. Easy to explain in the post. |
| One `Set` value can match several (#16546) | #16547 | Not as it is. From reading the diff, it matches greedily, so `new Set([{a: 1}, 2])` would stop equalling `new Set([expect.anything(), {a: 1}])`. A comment on the issue has a version that avoids this. Has conflicts. |

### Coverage, before V8 becomes the default

#16666 and #16699 have landed, so #16638 is no longer waiting for them. What is left is #16452, which merges V8 coverage as it arrives so that large projects use less memory (#14287). By @benjaminkincses, no failing CI any more, so it is ready for review.

### Can go in a minor

| PR or issue | Notes |
| --- | --- |
| #16504 | `Temporal` `instanceof` broke in 30.5 on Node 26. Should land before the post advertises `Temporal`. Has conflicts. |
| #16704 (#11698, 109 👍) | Brings back a global `fail()`. By @RamiNoodle733. Needs your decision, since you were against more globals in 2020. A good feature for the post if you want it. |
| #16460 | Fake `node:timers/promises`. Good feature for the post, static checks fail. |
| #16516 | Test progress next to `RUNS` (#14836). By @gjreddy. Visible to everyone, a good feature for the post. The conflicts are gone and no CI fails. |
| #16543 | Better messages for custom matchers. Has conflicts. |
| #16750 | Fixes a `whenCalledWith` branch that is lost after `withImplementation`. By @osfv, no failing CI. Should land before the post leads with `whenCalledWith`. |
| #16754, #16755, #16756, #16757, #16758, #16759, #16747, #16751 | Your bug fixes from 25 and 26 December for workers, reporters, mocks, snapshots and watch mode. Nothing for the post, except maybe #16759: watch mode with several projects ran everything twice per save. |
| #15152 | Babel 8 installs with peer dependency errors because of `babel-preset-current-node-syntax`. Less urgent if #16637 lands. |
| #16529 | `glob` advisory, 11 👍. Jest's own dependency is updated; what is left comes through `babel-plugin-istanbul`. |

### Not for 31

- ESM `jest.mock` (#10025, 188 👍) and #10976. The biggest gap in the ESM story, but it needs design work. See "Be honest about" above.
- #5913 looks partly fixed by #16656. #16449 covers the test environment part.
- Open PR that something merged has replaced: #16533 (#16513). The others from the last check are closed.

## Before publishing

- [ ] Confirm which default changes made it in, then pick the title
- [ ] Get before and after numbers from a real project for 29, 30 and 31, like the table in the Jest 30 post
- [ ] Measure the performance work together. Most numbers above are from one PR at a time, and many are microbenchmarks.
- [ ] Document the agent reporter, or drop it from the post
- [ ] Generate the contributor list from GitHub, including first-time contributors since 30.0
- [ ] Check every snippet against the release candidate
- [ ] Choose the authors

## Log

- 2026-12-24: First version. Covers the 361 PRs merged since 30.0.0 and all open PRs.
- 2026-12-24: Refocused on features, performance and native ESM. #16418, #16426, #16429, #16493 and #16531 landed.
- 2026-12-25: 30 PRs landed, not counting Renovate. New for the post: #16477, #16506, #16484, #16562 and stricter `toMatchObject`. New candidates: #16705 and #16704.
- 2026-12-26: 53 PRs landed, 26 of them yours. New for the post: faster files with many tests, several memory leaks, cheaper `moduleNameMapper`, ESM order and error codes, and more matchers that no longer pass by mistake. New candidates: #16737, #16746, #16733 and #16731.
