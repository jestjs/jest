---
id: troubleshooting
title: Troubleshooting
---

Uh oh, something went wrong? Use this guide to resolve issues with Jest.

## Tests are Failing and You Don't Know Why

Try using the [debugging support](https://nodejs.org/api/debugger.html) built into Node. Place a `debugger;` statement in any of your tests, and then, in your project's directory, run:

```bash
node --inspect-brk node_modules/.bin/jest --runInBand [any other arguments here]
or on Windows
node --inspect-brk ./node_modules/jest/bin/jest.js --runInBand [any other arguments here]
```

This will run Jest in a Node process that an external debugger can connect to. Note that the process will pause until the debugger has connected to it.

To debug in Google Chrome (or any Chromium-based browser), open your browser and go to `chrome://inspect` and click on "Open Dedicated DevTools for Node", which will give you a list of available node instances you can connect to. Click on the address displayed in the terminal (usually something like `localhost:9229`) after running the above command, and you will be able to debug Jest using Chrome's DevTools.

The Chrome Developer Tools will be displayed, and a breakpoint will be set at the first line of the Jest CLI script (this is done to give you time to open the developer tools and to prevent Jest from executing before you have time to do so). Click the button that looks like a "play" button in the upper right hand side of the screen to continue execution. When Jest executes the test that contains the `debugger` statement, execution will pause and you can examine the current scope and call stack.

:::note

The `--runInBand` cli option makes sure Jest runs the test in the same process rather than spawning processes for individual tests. Normally Jest parallelizes test runs across processes but it is hard to debug many processes at the same time.

:::

## Debugging in VS Code

There are multiple ways to debug Jest tests with [Visual Studio Code's](https://code.visualstudio.com) built-in [debugger](https://code.visualstudio.com/docs/nodejs/nodejs-debugging).

To attach the built-in debugger, run your tests as aforementioned:

```bash
node --inspect-brk node_modules/.bin/jest --runInBand [any other arguments here]
or on Windows
node --inspect-brk ./node_modules/jest/bin/jest.js --runInBand [any other arguments here]
```

Then attach VS Code's debugger using the following `launch.json` config:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "attach",
      "name": "Attach",
      "port": 9229
    }
  ]
}
```

To automatically launch and attach to a process running your tests, use the following configuration:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug Jest Tests",
      "type": "node",
      "request": "launch",
      "runtimeArgs": [
        "--inspect-brk",
        "${workspaceRoot}/node_modules/.bin/jest",
        "--runInBand"
      ],
      "console": "integratedTerminal",
      "internalConsoleOptions": "neverOpen"
    }
  ]
}
```

or the following for Windows:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug Jest Tests",
      "type": "node",
      "request": "launch",
      "runtimeArgs": [
        "--inspect-brk",
        "${workspaceRoot}/node_modules/jest/bin/jest.js",
        "--runInBand"
      ],
      "console": "integratedTerminal",
      "internalConsoleOptions": "neverOpen"
    }
  ]
}
```

If you are using Facebook's [`create-react-app`](https://github.com/facebookincubator/create-react-app), you can debug your Jest tests with the following configuration:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug CRA Tests",
      "type": "node",
      "request": "launch",
      "runtimeExecutable": "${workspaceRoot}/node_modules/.bin/react-scripts",
      "args": [
        "test",
        "--runInBand",
        "--no-cache",
        "--env=jsdom",
        "--watchAll=false"
      ],
      "cwd": "${workspaceRoot}",
      "console": "integratedTerminal",
      "internalConsoleOptions": "neverOpen"
    }
  ]
}
```

More information on Node debugging can be found [here](https://nodejs.org/api/debugger.html).

## Debugging in WebStorm

[WebStorm](https://www.jetbrains.com/webstorm/) has built-in support for Jest. Read [Testing With Jest in WebStorm](https://blog.jetbrains.com/webstorm/2018/10/testing-with-jest-in-webstorm/) to learn more.

## Caching Issues {#caching-issues}

The transform script was changed or Babel was updated and the changes aren't being recognized by Jest?

Retry with [`--no-cache`](CLI.md#--cache). Jest caches transformed module files to speed up test execution. If you are using your own custom transformer, consider adding a `getCacheKey` function to it: [getCacheKey in Relay](https://github.com/facebook/relay/blob/58cf36c73769690f0bbf90562707eadb062b029d/scripts/jest/preprocessor.js#L56-L61).

## Unresolved Promises

If a promise doesn't resolve at all, this error might be thrown:

```bash
- Error: Timeout - Async callback was not invoked within timeout specified by jasmine.DEFAULT_TIMEOUT_INTERVAL.
```

Most commonly this is being caused by conflicting Promise implementations. Consider replacing the global promise implementation with your own, for example `globalThis.Promise = jest.requireActual('promise');` and/or consolidate the used Promise libraries to a single one.

If your test is long running, you may want to consider to increase the timeout by calling `jest.setTimeout`

```js
jest.setTimeout(10_000); // 10 second timeout
```

## Watchman Issues

Try running Jest with [`--no-watchman`](CLI.md#--watchman) or set the `watchman` configuration option to `false`.

Also see [watchman troubleshooting](https://facebook.github.io/watchman/docs/troubleshooting).

## Tests are Extremely Slow on Docker and/or Continuous Integration (CI) server.

While Jest is most of the time extremely fast on modern multi-core computers with fast SSDs, it may be slow on certain setups as our users [have](https://github.com/jestjs/jest/issues/1395) [discovered](https://github.com/jestjs/jest/issues/1524#issuecomment-260246008).

Based on the [findings](https://github.com/jestjs/jest/issues/1524#issuecomment-262366820), one way to mitigate this issue and improve the speed by up to 50% is to run tests sequentially.

In order to do this you can run tests in the same thread using [`--runInBand`](CLI.md#--runinband):

```bash npm2yarn
# Using Jest CLI
jest --runInBand

# Using your package manager's `test` script (e.g. with create-react-app)
npm test -- --runInBand
```

Another alternative to expediting test execution time on Continuous Integration Servers such as Travis-CI is to set the max worker pool to ~_4_. Specifically on Travis-CI, this can reduce test execution time in half. Note: The Travis CI _free_ plan available for open source projects only includes 2 CPU cores.

```bash npm2yarn
# Using Jest CLI
jest --maxWorkers=4

# Using your package manager's `test` script (e.g. with create-react-app)
npm test -- --maxWorkers=4
```

If you use GitHub Actions, you can use [`github-actions-cpu-cores`](https://github.com/SimenB/github-actions-cpu-cores) to detect number of CPUs, and pass that to Jest.

```yaml
- name: Get number of CPU cores
  id: cpu-cores
  uses: SimenB/github-actions-cpu-cores@v2
- name: run tests
  run: yarn jest --max-workers ${{ steps.cpu-cores.outputs.count }}
```

Another thing you can do is use the [`shard`](CLI.md#--shard) flag to parallelize the test run across multiple machines.

## Where the time of a test run goes {#time-breakdown}

When a run takes 5 seconds or more, the summary shows how the test files spent their time:

```text
Time:        12.408 s (import 52%, transform 23%, tests 15%, setup 6%, environment 4%)
```

- `environment`: everything that a test file runs in. This is loading the transformers, the test framework, Jest's runtime and the [test environment](Configuration.md#testenvironment-node--jsdom--string), for example `jsdom`, then creating the environment and running its `setup` method. Transforming the file of a custom environment counts here, not as `transform`.
- `setup`: loading and running [`setupFiles`](Configuration.md#setupfiles-array) and [`setupFilesAfterEnv`](Configuration.md#setupfilesafterenv-array), and loading [`snapshotSerializers`](Configuration.md#snapshotserializers-arraystring).
- `transform`: [transforming](CodeTransformation.md) the files that the other phases load, or reading them from Jest's [cache](Configuration.md#cachedirectory-string). If this share is high, keep the cache between CI runs or use a faster transformer.
- `import`: loading the test file and the modules it imports, without transforming them, and running the code in `describe` blocks. Modules that a test or hook loads count as `tests`. If this share is high, see [Tests are slow to start](#tests-are-slow-to-start).
- `tests`: running the tests and their hooks, including `beforeAll`, `afterAll` and retries.

The percentages are shares of the time that all test files spent in these phases. Workers run test files in parallel, so this sum can be larger than the time of the run. The breakdown leaves out other work, such as starting workers, preparing the test framework inside each test file, collecting V8 coverage and the `teardown` method of the environment.

To see the milliseconds of each test file, run Jest with [`--json`](CLI.md#--json) and read `timeBreakdown` in each entry of `testResults`. Later versions can add phases, so look them up by name. Custom reporters and [`testResultsProcessor`](Configuration.md#testresultsprocessor-string) get the timestamps in `perfStats`. For example, `createTestEnvironmentStart` and `createTestEnvironmentEnd` show how long the test environment itself took, without the test framework and its `setup` method.

Only the default test runner, `jest-circus`, records when loading a test file finished. The breakdown leaves out files that failed to load, files run by a [`testRunner`](Configuration.md#testrunner-string) that doesn't use `jest-circus`, such as `jest-jasmine2`, and runs with [`--collectTests`](CLI.md#--collecttests).

## Tests are slow to start

A common cause is an import from a barrel file: a file that only re-exports other modules, such as the `index.js` of a component or icon library. An import of one name from a barrel loads every module that the barrel re-exports. A bundler can remove the unused modules. Jest runs the code without bundling it, so it loads all of them, as Node does. Each test file also has its own module registry, so each test file loads its imports again.

For example, the barrel of `@mui/icons-material` version 5 loads more than 10,000 modules. These times are for tests that render one icon, with a warm cache. They were measured with a development build of Jest 31 on Node 24.24.0, with 8 workers for the 24 files:

|               | Direct import | Barrel import |
| ------------- | ------------- | ------------- |
| 1 test file   | 0.5 s         | 1.4 s         |
| 24 test files | 1 s           | 3 s           |

To find out if this affects a test, log the number of modules that it loads. This works in test files that run as CommonJS, which is the default:

```js
test('number of loaded modules', () => {
  console.log(Object.keys(require.cache).length);
});
```

To see where the time goes, record a CPU profile of one test file. Node writes a `.cpuprofile` file that you can open in Chrome DevTools:

```bash
node --cpu-prof ./node_modules/jest/bin/jest.js --runInBand path/to/file.test.js
```

The solution is to load fewer modules. For example, this import loads every icon:

```js
import {Add} from '@mui/icons-material';
```

To load only the icon you need, import from its own path. Do the same for barrel files in your own code:

```js
import Add from '@mui/icons-material/Add';
```

If you cannot change the imports, and the package has a build with fewer modules, use [`moduleNameMapper`](Configuration.md#modulenamemapper-objectstring-string--arraystring) to load that build. For example, `lodash-es` has one file per function, and `lodash` is a single file. If `lodash` is also installed, you can load it instead:

```js tab title="jest.config.js"
const {defineConfig} = require('jest');

module.exports = defineConfig({
  moduleNameMapper: {
    '^lodash-es$': 'lodash',
  },
});
```

```ts tab title="jest.config.ts"
import {defineConfig} from 'jest';

export default defineConfig({
  moduleNameMapper: {
    '^lodash-es$': 'lodash',
  },
});
```

If the test does not need the package, mock it with [`jest.mock()`](JestObjectAPI.md#jestmockmodulename-factory-options) and a factory. Without a factory or a [manual mock](ManualMocks.md), Jest loads the real module to generate the mock, so the test is not faster. `jest.mock()` does not mock ES modules: see [Module mocking in ESM](ECMAScriptModules.md#module-mocking-in-esm).

```js
jest.mock('@mui/icons-material', () => ({
  Add: () => null,
}));
```

## `coveragePathIgnorePatterns` seems to not have any effect.

Make sure you are not using the `babel-plugin-istanbul` plugin. Jest wraps Istanbul, and therefore also tells Istanbul what files to instrument with coverage collection. When using `babel-plugin-istanbul`, every file that is processed by Babel will have coverage collection code, hence it is not being ignored by `coveragePathIgnorePatterns`.

## Defining Tests

Tests must be defined synchronously for Jest to be able to collect your tests.

As an example to show why this is the case, imagine we wrote a test like so:

```js
// Don't do this it will not work
setTimeout(() => {
  it('passes', () => expect(1).toBe(1));
}, 0);
```

When Jest runs your test to collect the `test`s it will not find any because we have set the definition to happen asynchronously on the next tick of the event loop. This means when you are using `test.each` you cannot set the table asynchronously within a `beforeEach` / `beforeAll`.

## Still unresolved?

See [Help](/help).
