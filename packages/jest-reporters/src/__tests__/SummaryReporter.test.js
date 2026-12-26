/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

import {stripVTControlCharacters} from 'node:util';
import {TestPathPatterns} from '@jest/pattern';
import {makeEmptyAggregatedTestResult} from '@jest/test-result';

let SummaryReporter;

const env = {...process.env};
const now = Date.now;
const write = process.stderr.write;
const globalConfig = {
  rootDir: 'root',
  testPathPatterns: new TestPathPatterns([]),
  watch: false,
};

let results = [];

function requireReporter() {
  jest.isolateModules(() => {
    SummaryReporter = require('../SummaryReporter').default;
  });
}

beforeEach(() => {
  process.env.npm_lifecycle_event = 'test';
  process.env.npm_lifecycle_script = 'jest';
  process.stderr.write = result => results.push(result);
  Date.now = () => 10;
});

afterEach(() => {
  results = [];
  process.env = env;
  process.stderr.write = write;
  Date.now = now;
});

test('snapshots needs update with npm test', () => {
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 0,
    numTotalTestSuites: 1,
    numTotalTests: 1,
    snapshot: {
      filesUnmatched: 1,
      total: 2,
      uncheckedKeysByFile: [],
      unmatched: 2,
    },
    startTime: 0,
    testResults: [],
  };

  process.env.npm_config_user_agent = 'npm';
  requireReporter();
  const testReporter = new SummaryReporter(globalConfig);
  testReporter.onRunComplete(new Set(), aggregatedResults);
  expect(results.join('')).toMatchSnapshot();
});

test('snapshots needs update with yarn test', () => {
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 0,
    numTotalTestSuites: 1,
    numTotalTests: 1,
    snapshot: {
      filesRemovedList: [],
      filesUnmatched: 1,
      total: 2,
      uncheckedKeysByFile: [],
      unmatched: 2,
    },
    startTime: 0,
    testResults: [],
  };

  process.env.npm_config_user_agent = 'yarn';
  requireReporter();
  const testReporter = new SummaryReporter(globalConfig);
  testReporter.onRunComplete(new Set(), aggregatedResults);
  expect(results.join('')).toMatchSnapshot();
});

test('snapshots needs update when launched through npx', () => {
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 0,
    numTotalTestSuites: 1,
    numTotalTests: 1,
    snapshot: {
      filesUnmatched: 1,
      total: 1,
      uncheckedKeysByFile: [],
      unmatched: 1,
    },
    startTime: 0,
    testResults: [],
  };

  // npx sets the lifecycle event to "npx" and the script to the jest binary.
  // The suite aliases process.env to one object, so put the agent back.
  const previousUserAgent = process.env.npm_config_user_agent;
  process.env.npm_lifecycle_event = 'npx';
  process.env.npm_lifecycle_script =
    '/tmp/project/node_modules/.bin/jest obs.test.js';
  process.env.npm_config_user_agent = 'npm';
  try {
    requireReporter();
    const testReporter = new SummaryReporter(globalConfig);
    testReporter.onRunComplete(new Set(), aggregatedResults);
    const output = results.join('');
    expect(output).toContain('re-run jest with `-u`');
    expect(output).not.toContain('npm run npx');
  } finally {
    if (previousUserAgent === undefined) {
      delete process.env.npm_config_user_agent;
    } else {
      process.env.npm_config_user_agent = previousUserAgent;
    }
  }
});

test('snapshots all have results (no update)', () => {
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 0,
    numTotalTestSuites: 1,
    numTotalTests: 1,
    snapshot: {
      added: 1,
      didUpdate: false,
      filesAdded: 1,
      filesRemoved: 1,
      filesRemovedList: [],
      filesUnmatched: 1,
      filesUpdated: 1,
      matched: 2,
      total: 2,
      unchecked: 1,
      uncheckedKeysByFile: [
        {
          filePath: 'path/to/suite_one',
          keys: ['unchecked snapshot 1'],
        },
      ],
      unmatched: 1,
      updated: 1,
    },
    startTime: 0,
    testResults: [],
  };

  requireReporter();
  const testReporter = new SummaryReporter(globalConfig);
  testReporter.onRunComplete(new Set(), aggregatedResults);
  expect(results.join('').replaceAll('\\', '/')).toMatchSnapshot();
});

test('snapshots all have results (after update)', () => {
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 0,
    numTotalTestSuites: 1,
    numTotalTests: 1,
    snapshot: {
      added: 1,
      didUpdate: true,
      filesAdded: 1,
      filesRemoved: 1,
      filesRemovedList: [],
      filesUnmatched: 1,
      filesUpdated: 1,
      matched: 2,
      total: 2,
      unchecked: 1,
      uncheckedKeysByFile: [
        {
          filePath: 'path/to/suite_one',
          keys: ['unchecked snapshot 1'],
        },
      ],
      unmatched: 1,
      updated: 1,
    },
    startTime: 0,
    testResults: [],
  };

  requireReporter();
  const testReporter = new SummaryReporter(globalConfig);
  testReporter.onRunComplete(new Set(), aggregatedResults);
  expect(results.join('').replaceAll('\\', '/')).toMatchSnapshot();
});

describe('summaryThreshold option', () => {
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 2,
    numRuntimeErrorTestSuites: 0,
    numTotalTestSuites: 3,
    numTotalTests: 3,
    snapshot: {
      filesRemovedList: [],
      filesUnmatched: 0,
      total: 0,
      uncheckedKeysByFile: [],
      unmatched: 0,
    },
    startTime: 0,
    testResults: [
      {
        failureMessage: 'FailureMessage1',
        numFailingTests: 1,
        testFilePath: 'path1',
        testResults: [],
      },
      {
        failureMessage: 'FailureMessage2',
        numFailingTests: 1,
        testFilePath: 'path2',
        testResults: [],
      },
    ],
  };

  it('Should print failure messages when number of test suites is over the threshold', () => {
    const options = {
      summaryThreshold: aggregatedResults.numTotalTestSuites - 1,
    };

    requireReporter();
    const testReporter = new SummaryReporter(globalConfig, options);
    testReporter.onRunComplete(new Set(), aggregatedResults);
    expect(results.join('').replaceAll('\\', '/')).toMatchSnapshot();
  });

  it('Should not print failure messages when number of test suites is under the threshold', () => {
    const options = {
      summaryThreshold: aggregatedResults.numTotalTestSuites + 1,
    };

    requireReporter();
    const testReporter = new SummaryReporter(globalConfig, options);
    testReporter.onRunComplete(new Set(), aggregatedResults);
    expect(results.join('').replaceAll('\\', '/')).toMatchSnapshot();
  });

  it('Should not print failure messages when number of test suites is equal to the threshold', () => {
    const options = {
      summaryThreshold: aggregatedResults.numTotalTestSuites,
    };

    requireReporter();
    const testReporter = new SummaryReporter(globalConfig, options);
    testReporter.onRunComplete(new Set(), aggregatedResults);
    expect(results.join('').replaceAll('\\', '/')).toMatchSnapshot();
  });

  it('Should not print warnings in the summary of failing tests', () => {
    const options = {
      summaryThreshold: aggregatedResults.numTotalTestSuites - 1,
    };

    requireReporter();
    const testReporter = new SummaryReporter(globalConfig, options);
    testReporter.onRunComplete(new Set(), {
      ...aggregatedResults,
      testResults: [
        ...aggregatedResults.testResults,
        {
          failureMessage: 'WarningMessage',
          numFailingTests: 0,
          numWarnTests: 1,
          testFilePath: 'path3',
          testResults: [],
        },
        {
          failureMessage: 'FailureAndWarningMessage',
          numFailingTests: 1,
          numWarnTests: 1,
          testFilePath: 'path4',
          testResults: [],
        },
      ],
    });

    const output = results.join('');
    expect(output).toContain('FailureMessage1');
    expect(output).toContain('FailureAndWarningMessage');
    expect(output).not.toContain('path3');
  });

  it('Should throw error if threshold is not a number', () => {
    const options = {
      summaryThreshold: 'not a number',
    };

    requireReporter();
    expect(() => new SummaryReporter(globalConfig, options)).toThrow(
      'The option summaryThreshold should be a number',
    );
  });
});

test.each([
  ['a passing', '\n', {numFailingTests: 0}],
  ['a warning', '', {numFailingTests: 0, numWarnTests: 1}],
  ['a failing', '', {numFailingTests: 1}],
])('lines up the summary after %s test file', (_, newline, counts) => {
  const aggregatedResults = {
    numTotalTestSuites: 1,
    snapshot: {},
    startTime: 0,
    testResults: [{...counts, testResults: []}],
  };

  requireReporter();
  new SummaryReporter(globalConfig).onRunComplete(new Set(), aggregatedResults);

  expect(stripVTControlCharacters(results.join(''))).toMatch(
    new RegExp(`^${newline}Test Suites:`),
  );
});

test('keeps characters outside the BMP intact in the failure summary', () => {
  const failure = {
    failureMessage: 'expected 😀',
    numFailingTests: 1,
    perfStats: {runtime: 0, slow: false},
    testFilePath: '/root/a.test.js',
    testResults: [],
  };
  const aggregatedResults = {
    numFailedTestSuites: 1,
    numFailedTests: 1,
    numPassedTestSuites: 0,
    numRuntimeErrorTestSuites: 0,
    numTotalTestSuites: 2,
    numTotalTests: 2,
    snapshot: {filesUnmatched: 0, total: 0, uncheckedKeysByFile: []},
    startTime: 0,
    testResults: [failure, failure],
  };

  requireReporter();
  const testReporter = new SummaryReporter(globalConfig, {summaryThreshold: 1});
  testReporter.onRunComplete(new Set(), aggregatedResults);

  const output = Buffer.concat(results.map(chunk => Buffer.from(chunk)));
  expect(output.toString()).toContain('expected 😀');
});

test('snapshots needs update from a script that npm runs on publish', () => {
  process.env.npm_config_user_agent = 'npm';
  process.env.npm_lifecycle_event = 'prepublish';
  requireReporter();
  new SummaryReporter(globalConfig).onRunComplete(new Set(), {
    numTotalTestSuites: 1,
    snapshot: {filesUnmatched: 1, uncheckedKeysByFile: [], unmatched: 1},
    startTime: 0,
    testResults: [],
  });

  // `npm prepublish` is not a command.
  expect(results.join('')).toContain('run `npm run prepublish -- -u`');
});

test.each([
  {nonFlagArgs: [], summary: 'Ran all test suites.'},
  {
    nonFlagArgs: ['a.test.js'],
    summary: 'Ran all test suites within paths "a.test.js".',
  },
])(
  'names the paths of `runTestsByPath` only when there are any: $nonFlagArgs',
  ({nonFlagArgs, summary}) => {
    requireReporter();
    new SummaryReporter({
      ...globalConfig,
      nonFlagArgs,
      runTestsByPath: true,
    }).onRunComplete(new Set(), {
      numTotalTestSuites: 1,
      snapshot: {uncheckedKeysByFile: []},
      startTime: 0,
      testResults: [],
    });

    expect(stripVTControlCharacters(results.join(''))).toContain(summary);
  },
);

describe('flaky tests', () => {
  const run = (testResults, displayName, retriedSetups) => {
    requireReporter();
    new SummaryReporter(globalConfig).onRunComplete(new Set(), {
      ...makeEmptyAggregatedTestResult(),
      numPassedTestSuites: 1,
      numPassedTests: 1,
      numTotalTestSuites: 1,
      numTotalTests: 1,
      startTime: 0,
      testResults: [
        {
          displayName,
          retriedSetups,
          testFilePath: 'root/dir/flaky.test.js',
          testResults,
        },
      ],
    });
    return results.join('');
  };

  test('lists the tests that passed on a retry', () => {
    const output = run([
      {
        ancestorTitles: ['outer', 'inner'],
        failedAttempts: 1,
        status: 'passed',
        title: 'once',
      },
      {ancestorTitles: [], failedAttempts: 2, status: 'passed', title: 'twice'},
      {ancestorTitles: [], failedAttempts: 0, status: 'passed', title: 'fine'},
      {
        ancestorTitles: [],
        failedAttempts: 3,
        status: 'failed',
        title: 'broken',
      },
      {ancestorTitles: [], status: 'passed', title: 'other runner'},
    ]);

    expect(output).toMatchSnapshot();
  });

  test('lists a failed beforeAll once, before the tests of the file', () => {
    const output = run(
      [
        {
          ancestorTitles: ['a'],
          failedAttempts: 1,
          status: 'passed',
          title: 'b',
        },
      ],
      undefined,
      [
        {failedAttempts: 2, status: 'passed', titles: ['a']},
        {failedAttempts: 1, status: 'failed', titles: ['broken']},
      ],
    );

    expect(output).toMatch(
      /flaky\.test\.js.* › a › beforeAll \(failed 2 times\)\n.*flaky\.test\.js.* › a › b \(failed 1 time\)\n\n/,
    );
    expect(output).not.toContain('broken');
  });

  test('sorts the test files', () => {
    requireReporter();
    const testResults = ['c', 'a', 'b'].map(name => ({
      testFilePath: `root/${name}.test.js`,
      testResults: [
        {ancestorTitles: [], failedAttempts: 1, status: 'passed', title: 'z'},
        {ancestorTitles: [], failedAttempts: 1, status: 'passed', title: 'y'},
      ],
    }));
    new SummaryReporter(globalConfig).onRunComplete(new Set(), {
      ...makeEmptyAggregatedTestResult(),
      numTotalTestSuites: 3,
      startTime: 0,
      testResults,
    });

    expect(results.join('').match(/[abc]\.test\.js|› [yz]/g)).toEqual(
      ['a', 'b', 'c'].flatMap(name => [
        `${name}.test.js`,
        '› z',
        `${name}.test.js`,
        '› y',
      ]),
    );
  });

  test('sorts the results of a file by project', () => {
    requireReporter();
    new SummaryReporter(globalConfig).onRunComplete(new Set(), {
      ...makeEmptyAggregatedTestResult(),
      numTotalTestSuites: 4,
      startTime: 0,
      testResults: ['node', undefined, 'browser', undefined].map(name => ({
        displayName: name && {color: 'blue', name},
        testFilePath: 'root/a.test.js',
        testResults: [
          {ancestorTitles: [], failedAttempts: 1, status: 'passed', title: 'z'},
        ],
      })),
    });

    expect(
      results
        .join('')
        .split('\n')
        .filter(line => line.includes('a.test.js'))
        .map(line => line.match(/node|browser/)?.[0]),
    ).toEqual([undefined, undefined, 'browser', 'node']);
  });

  test('shows the project of a test', () => {
    const output = run(
      [{ancestorTitles: [], failedAttempts: 1, status: 'passed', title: 'a'}],
      {color: 'blue', name: 'frontend'},
    );

    expect(output).toMatch(/ frontend .*flaky\.test\.js/);
  });

  test('prints nothing without a flaky test', () => {
    expect(
      run([
        {ancestorTitles: [], failedAttempts: 0, status: 'passed', title: 'a'},
      ]),
    ).not.toContain('Flaky');
  });
});
