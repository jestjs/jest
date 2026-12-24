# Jest 31 blog post: plan and tracker

Working notes, not published. Delete this file when the post ships.

**Last checked:** 2026-12-24 (`main` at `8d317ff2c`, newest PR #16696)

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

## Angle

31 finishes what the 30.x minors started: Jest runs your code the way Node does, with less in between. Title ideas:

- Jest 31: Closer to Node
- Jest 31: New Defaults, Less Babel (only if #16637 and #16638 land)

## Outline

1. **Intro.** What 31 is, install command, upgrade guide.
2. **Breaking changes.** Node, TypeScript, JSON import attributes, jsdom. Link to the guide for the rest.
3. **New defaults.** Babel, coverage provider, globals cleanup. Reason and opt-out for each.
4. **In case you missed it: Jest 30.1 to 30.5.** The biggest section, with these headings:
   - `whenCalledWith`
   - Native ESM: `require(esm)`, automocks, Node parity
   - TypeScript without a transformer
   - Retrying a whole `describe`
   - Fake timers: `Temporal` and tick modes
   - Better failures: `AggregateError` and `cause`
   - Smaller things: `defineConfig`, `--collectTests`, the agent reporter, the new watcher
5. **Performance and memory.** 30.5 and 31 together, including the "Jest 30 is slower than 29" fixes.
6. **What's next.** ESM mocking, reporters.
7. **Thanks.**

## Highlights from 30.x

### Lead items

| Item | Since | PRs | Notes |
| --- | --- | --- | --- |
| `mockFn.whenCalledWith(...args)` | 30.5 | #16053 | By @timkindberg. Asked for in #6180 and #13811. The snippet in the 30.5.0 release notes can be reused. |
| `require(esm)` | 30.4 | #16074, #16062, #16063 | Node 24.9+, still needs `--experimental-vm-modules`. |
| ESM automocks and `__mocks__` | 30.5 | #16391 | Node 24.9+. Graphs with top-level await still throw. `jest.unstable_mockModule` is still unstable. |
| Module system matches Node | 30.4, 30.5 | #16050, #16143, #16363 to #16368, #16375, #16389 | One paragraph, not a list. The remaining differences are documented on the ECMAScript Modules page. |
| TypeScript type stripping | 30.5.2 | #16421 | Used when no transformer claims the file. No `.tsx`, `enum`, `namespace` or parameter properties. Sets up #16637. |
| Describe-level retries | 30.5 | #16322 | By @soltonigiri. `jest.retryTimes(3, {entireDescribe: true})`. |
| `Temporal` in fake timers | 30.4 | #16128, #16131 | `Temporal.Now.*` is faked, and durations and instants are accepted. Regression in 30.5: see #16504 below. |

### Worth a short mention

| Item | Since | PRs | Notes |
| --- | --- | --- | --- |
| `AggregateError` and nested `cause` in failures | 30.5 | #16316 | By @aojunhao123. The PR has good before and after output. |
| `defineConfig` and `mergeConfig` | 30.3 | #15844 | By @ahnpnl. |
| Agent reporter | 30.3 | 3f1793206 | By @cpojer. Prints only failures and the summary when an AI agent runs Jest. Not in the docs yet. |
| `--collectTests` | 30.4, 30.5 | #16006, #16259 | Lists tests without running them. `.each` is expanded since 30.5 (@alexander-turner). |
| `jest.setTimerTickMode()` | 30.3 | #15871 | By @atscott. |
| `@parcel/watcher` replaces the old watchers | 30.5 | #16188, #16187 | Users notice it through reliability, mostly on Windows and without watchman. |
| React 19 in `pretty-format` | 30.4 | #16123 |  |
| `jest.config.mts` | 30.4 | #16005 |  |
| Per-project `verbose` and `silent` | 30.4 | #16133 |  |
| Runner options as `['runner', {…}]` | 30.4.1 | #16141 |  |
| `workerGracefulExitTimeout` | 30.4 | #15984 |  |

### Performance and memory in 30.x

| Item | PRs | Number to quote |
| --- | --- | --- |
| Module resolution | #16371, #16373 | 6900 to 2044 ns per warm resolution (microbenchmark on this repo) |
| Lazy Babel in `jest-snapshot` | #16387 | About 200 fewer modules in every test process |
| No watchman processes on warm runs | #16386 | 16 spawns to 0 in this repo, about 330 ms of an 800 ms run |
| Less work per `require` | #16376 |  |
| `source-map-support` replaced | #16327 | Fixes a leak that kept every finished test file's sandbox in memory |

### Leave out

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
| ✅ | Custom resolvers no longer see Jest's own modules | #16656 | One line |
| ✅ | `coverageMap` is ready before `onRunComplete` | #16431 | One line, for reporter authors. By @soltonigiri. |
| ✅ | 1-indexed columns, `getCallsite` removed | #16632 | Guide only |
| 🟡 draft | Babel is no longer the default transform | #16637 | Yes, the main story if it lands |
| 🟡 draft | `coverageProvider` defaults to `v8` | #16638 | Yes, together with #16637 |
| 🟡 draft | `globalsCleanup` defaults to `on` | #16633 | Yes. Jest 30's post announced it. |
| 🟡 draft | `.mts` is always ESM, `.cts` always CommonJS | #16636 | Yes, one or two sentences |
| 🟡 | `--projects` reads the global config from the cwd | #16414 | One line |
| 🟡 draft | Each test gets its own snapshot keys | #16349 | One line. Some snapshots of tests with duplicate names or hints need updating. |
| 🟡 draft | Snapshot hints must be strings | #16634 | Guide only |
| 🟡 draft | `DescribeBlock.tests` removed | #16635 | Guide only |

### Features and fixes

| Status | Change | PR | In the post? |
| --- | --- | --- | --- |
| ✅ | A worker on Node 22 no longer slows down with every test file | #16553 | Yes. By @maschwenk. 400 files with `-i`: 10.3 s to 4.9 s on Node 22. Explains part of #15718, "Jest 30 slower than 29". |
| ✅ | V8 coverage no longer keeps every test file's code in memory | #16647 | Yes, next to the coverage default. After 15 files on Node 22: 250 MB to 37 MB. |
| ✅ | `globalsCleanup` cleans plain objects, arrays, class instances and functions | #16691 | Yes, next to #16633 |
| ✅ | Cross-realm errors are recognised in `equals` and `toThrow` | #16608 | One line. By @joshkel and @muhammadmobi. |
| ✅ | No blocked install script warning on npm 12 | #16527 | One line. By @JounQin. |
| ✅ | `process.exitCode` stays inside the test file | #16610 | Maybe |
| ✅ | Slow regular expressions removed | #16675, #16677 | No |
| 🟡 | One bad file no longer loses the whole V8 coverage report | #16666 | No, but it should land before #16638 |
| 🟡 | `yargs` v18 | #16696 | No |
| 🟡 | `.not.toHaveBeenCalledWith` error output | #16689 | No |

## Candidates for 31

My suggestions. CI state and conflicts are as of the last check.

### Needs a major, or goes with one that does

| Candidate | Why now | State |
| --- | --- | --- |
| #16637, #16638, #16633, #16636 | The four default changes. Landing them early gives them time in the `next` prereleases. | Yours, drafts, no failing CI |
| #16688 jsdom 31 (#16000) | jsdom 31 supports exactly the Node versions Jest 31 does, so this is the first release that can take it. #16630 already did part of the work. | Renovate PR, most test jobs fail |
| #16163 `.rejects.toThrow` accepts what `.toThrow` accepts | You said in May it may have to wait for 31. | By @joshkel, not marked for 31 |
| #16402 ESM `snapshotResolver` and `snapshotSerializers` (#11167) | Loads both outside the sandbox, which can change behaviour. | By @soltonigiri. Your last review comments are addressed, needs a new review. Then close #12014. |
| #16425 `@jest-environment` below other comments (#12573) | Files whose pragma is ignored today would change environment. | By @irfanfandi, waiting for review, has conflicts |
| #16349, #16414, #16634, #16635 | Already marked as breaking. #16635 also closes #9974. | Yours. #16349 has conflicts. |

### Assertions that pass when they should fail

Each of these is a bug fix that will turn some green tests red, so a major is the right place. Landing them together also gives the post a "stricter equality" paragraph.

| Bug | PRs | Suggestion |
| --- | --- | --- |
| `objectContaining`, `arrayContaining` and `arrayOf` accept any `Set` or `Map` (#16508) | #16512, #16552 | #16552: one shared place, and it has tests for it. Close the other. |
| Any two `File` or `Blob` objects are equal in jsdom (#16613) | #16614, #16651, #16670 | #16670: the only one that still compares added properties |
| One `Set` value can match several (#16546) | #16547 | Not as it is. From reading the diff, it matches greedily, so `new Set([{a: 1}, 2])` would stop equalling `new Set([expect.anything(), {a: 1}])`. A comment on the issue has a version that avoids this. Has conflicts. |
| `toMatchObject` accepts any regular expression | #16563 | Review |
| `toMatchObject` accepts any `URL` | #16626 | Review |

### Coverage, before V8 becomes the default

| PR | Why |
| --- | --- |
| #16666 | Yours. Without it, one file that cannot be converted means no report. |
| #16447 | Stops type-only files from showing as uncovered, which #16638 lists as a known downside |
| #16452 | Merges V8 coverage as it arrives, so large projects use less memory (#14287) |

### Performance and memory

| PR | Why |
| --- | --- |
| #16477, #16505, #16524 | Three PRs for the same fix: do not read a module's source when its transform is cached. One reports a CI run going from 572 s to 465 s, and Sentry saw savings too. Pick one; #16477 is the oldest and has no failing CI. Good number for the post. |
| #16612 | Releases overwritten globals. You asked for it to wait until old Node versions were dropped, which is done. Has conflicts. |
| #16570 (#16523) | Test files stay in memory with `--runInBand` on Node 24+. Test jobs fail, so the approach needs a look. |

### Can go in a minor

| PR or issue | Notes |
| --- | --- |
| #16504 | `Temporal` `instanceof` broke in 30.5 on Node 26. Should land before the post advertises `Temporal`. Has conflicts. |
| #16510 | Project-level `testTimeout` is ignored. Five PRs: #16513, #16514, #16519, #16533, #16536. |
| #16460 | Fake `node:timers/promises`. Good feature for the post, static checks fail. |
| #16516 | Test progress next to `RUNS` (#14836). Visible to everyone, has conflicts. |
| #16543, #16484 | Better messages for custom matchers and for `.resolves` and `.rejects`. #16543 has conflicts. |
| #15152 | Babel 8 installs with peer dependency errors because of `babel-preset-current-node-syntax`. Less urgent if #16637 lands. |
| #16529 | `glob` advisory, 11 👍. Jest's own dependency is updated; what is left comes through `babel-plugin-istanbul`. |

### Not for 31

- ESM `jest.mock` (#10025, 188 👍) and #10976. The biggest gap in the ESM story, but it needs design work. Mention under "What's next".
- #5913 looks partly fixed by #16656. #16449 covers the test environment part.
- #16164 can be closed, since #16608 replaced it.

## Before publishing

- [ ] Confirm which default changes made it in, then pick the title
- [ ] Get before and after numbers from a real project for 29, 30 and 31, like the table in the Jest 30 post
- [ ] Document the agent reporter, or drop it from the post
- [ ] Generate the contributor list from GitHub, including first-time contributors since 30.0
- [ ] Check every snippet against the release candidate
- [ ] Choose the authors

## Log

- 2026-12-24: First version. Covers the 361 PRs merged since 30.0.0 and all open PRs.
