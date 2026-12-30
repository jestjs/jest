/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {cleanup, extractSummary, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(__dirname, '../timeouts');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('exceeds the timeout', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `
      jest.setTimeout(20);

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 100);
        });
      });
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  const regexToMatch =
    process.env.JEST_JASMINE === '1'
      ? /(Async callback was not invoked within the 20 ms timeout specified by jest\.setTimeout\.)/
      : /(Exceeded timeout of 20 ms for a test\.)/;

  expect(rest).toMatch(/(jest\.setTimeout\(20\))/);
  expect(rest).toMatch(regexToMatch);
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(1);
});

test('does not exceed the timeout', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `
      jest.setTimeout(1000);

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 20);
        });
      });
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  expect(rest).toMatchSnapshot();
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(0);
});

test('exceeds the command line testTimeout', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 1000);
        });
      });
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, [
    '-w=1',
    '--ci=false',
    '--testTimeout=200',
  ]);
  const {rest, summary} = extractSummary(stderr);
  const regexToMatch =
    process.env.JEST_JASMINE === '1'
      ? /(Async callback was not invoked within the 200 ms timeout specified by jest\.setTimeout\.)/
      : /(Exceeded timeout of 200 ms for a test\.)/;
  expect(rest).toMatch(regexToMatch);
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(1);
});

test('does not exceed the command line testTimeout', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 200);
        });
      });
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, [
    '-w=1',
    '--ci=false',
    '--testTimeout=1000',
  ]);
  const {rest, summary} = extractSummary(stderr);
  expect(rest).toMatchSnapshot();
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(0);
});

test('exceeds the testTimeout of a project config', () => {
  writeFiles(DIR, {
    'a/__tests__/a-banana.js': `

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 1000);
        });
      });
    `,
    'package.json': JSON.stringify({
      jest: {
        projects: [
          {displayName: 'a', rootDir: '<rootDir>/a', testTimeout: 200},
        ],
      },
    }),
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  const regexToMatch =
    process.env.JEST_JASMINE === '1'
      ? /(Async callback was not invoked within the 200 ms timeout specified by jest\.setTimeout\.)/
      : /(Exceeded timeout of 200 ms for a test\.)/;
  expect(rest).toMatch(regexToMatch);
  expect(summary).toMatch('Tests:       1 failed, 1 total');
  expect(exitCode).toBe(1);
});

test('falls back to the root testTimeout for a project that does not set one', () => {
  writeFiles(DIR, {
    'a/__tests__/a-banana.js': `

      test('uses the project timeout', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 500);
        });
      });
    `,
    'b/__tests__/b-banana.js': `

      test('uses the root timeout', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 500);
        });
      });
    `,
    'package.json': JSON.stringify({
      jest: {
        projects: [
          {displayName: 'a', rootDir: '<rootDir>/a', testTimeout: 5000},
          {displayName: 'b', rootDir: '<rootDir>/b'},
        ],
        testTimeout: 200,
      },
    }),
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  expect(rest).toMatch('● uses the root timeout');
  expect(rest).not.toMatch('● uses the project timeout');
  expect(summary).toMatch('Tests:       1 failed, 1 passed, 2 total');
  expect(exitCode).toBe(1);
});

test('exceeds the timeout parameter', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 1000);
        });
      }, 200);
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  const regexToMatch =
    process.env.JEST_JASMINE === '1'
      ? /(Async callback was not invoked within the 200 ms timeout specified by jest\.setTimeout\.)/
      : /(Exceeded timeout of 200 ms for a test\.)/;
  expect(rest).toMatch(regexToMatch);
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(1);
});

test('does not exceed the timeout parameter', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `

      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 200);
        });
      }, 1000);
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  expect(rest).toMatchSnapshot();
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(0);
});

test('exceeds the timeout specifying that `done` has not been called', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `
      jest.setTimeout(20);

      test('banana', (done) => {
        expect(1 + 1).toBe(2);
      });
    `,
    'package.json': '{}',
  });

  const {stderr, exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  const {rest, summary} = extractSummary(stderr);
  const regexToMatch =
    process.env.JEST_JASMINE === '1'
      ? /(Async callback was not invoked within the 20 ms timeout specified by jest\.setTimeout\.)/
      : /(Exceeded timeout of 20 ms for a test while waiting for `done\(\)` to be called\.)/;
  expect(rest).toMatch(/(jest\.setTimeout\(20\))/);
  expect(rest).toMatch(regexToMatch);
  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(1);
});

test('does not exceed project config testTimeout', () => {
  writeFiles(DIR, {
    '__tests__/a-banana.js': `
      test('banana', () => {
        return new Promise(resolve => {
          setTimeout(resolve, 200);
        });
      });
    `,
    'jest.config.js': `
      module.exports = {
        projects: [
          {
            displayName: 'subproject',
            rootDir: '<rootDir>',
            testTimeout: 1000,
          },
        ],
      };
    `,
    'package.json': '{}',
  });

  const {exitCode} = runJest(DIR, ['-w=1', '--ci=false']);
  expect(exitCode).toBe(0);
});

describe('`jest.setTimeout` called by a running test or hook', () => {
  const testInCircus = process.env.JEST_JASMINE === '1' ? test.skip : test;
  const sleep =
    'const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));';
  const runWithTimeout = (testTimeout: number) => {
    const {stderr, exitCode} = runJest(DIR, [
      '-w=1',
      '--ci=false',
      `--testTimeout=${testTimeout}`,
    ]);
    return {...extractSummary(stderr), exitCode};
  };

  test('applies to the test', () => {
    writeFiles(DIR, {
      '__tests__/before-each.js': `
        ${sleep}
        beforeEach(() => {
          jest.setTimeout(10_000);
        });

        test('test after the hook', () => sleep(600));
      `,
      '__tests__/test-done.js': `
        test('test with a callback', done => {
          jest.setTimeout(10_000);
          setTimeout(done, 600);
        });
      `,
      '__tests__/test.js': `
        ${sleep}
        test('async test', async () => {
          jest.setTimeout(10_000);
          await sleep(600);
        });
      `,
      'package.json': '{}',
    });

    const {summary, exitCode} = runWithTimeout(200);
    expect(summary).toMatch('Tests:       3 passed, 3 total');
    expect(exitCode).toBe(0);
  });

  test('applies to the rest of the file from `beforeAll`', () => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        ${sleep}
        beforeAll(async () => {
          jest.setTimeout(10_000);
          await sleep(600);
        });

        test('banana', () => sleep(600));
        test('apple', () => sleep(600));
      `,
      'package.json': '{}',
    });

    const {summary, exitCode} = runWithTimeout(200);
    expect(summary).toMatch('Tests:       2 passed, 2 total');
    expect(exitCode).toBe(0);
  });

  testInCircus('applies after an `await`', () => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        ${sleep}
        test('longer', async () => {
          await sleep(10);
          jest.setTimeout(10_000);
          await sleep(1500);
        });

        test('shorter', async () => {
          await sleep(10);
          jest.setTimeout(50);
          await sleep(700);
        });
      `,
      'package.json': '{}',
    });

    const {rest, summary, exitCode} = runWithTimeout(1000);
    expect(rest).toMatch('✓ longer');
    expect(rest).toMatch('✕ shorter');
    expect(rest).toMatch('Exceeded timeout of 50 ms for a test.');
    expect(summary).toMatch('Tests:       1 failed, 1 passed, 2 total');
    expect(exitCode).toBe(1);
  });

  testInCircus('does not apply to other tests', () => {
    writeFiles(DIR, {
      '__tests__/concurrent.js': `
        ${sleep}
        test.concurrent('shorter', async () => {
          jest.setTimeout(50);
          await sleep(300);
        });

        test.concurrent('at the same time', () => sleep(300));
      `,
      '__tests__/serial.js': `
        ${sleep}
        test('shorter', async () => {
          jest.setTimeout(50);
          await sleep(300);
        });

        test('next', () => sleep(300));
      `,
      'package.json': '{}',
    });

    const {summary, exitCode} = runWithTimeout(5000);
    expect(summary).toMatch('Tests:       2 failed, 2 passed, 4 total');
    expect(exitCode).toBe(1);
  });

  test('does not override the timeout parameter', () => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        ${sleep}
        test('banana', async () => {
          jest.setTimeout(10_000);
          await sleep(1000);
        }, 200);
      `,
      'package.json': '{}',
    });

    const {rest, exitCode} = runWithTimeout(5000);
    expect(rest).toMatch(
      process.env.JEST_JASMINE === '1'
        ? 'Async callback was not invoked within the 200 ms timeout specified by jest.setTimeout.'
        : 'Exceeded timeout of 200 ms for a test.',
    );
    expect(exitCode).toBe(1);
  });
});

describe('fake timers in the timeout error', () => {
  const testInCircus = process.env.JEST_JASMINE === '1' ? test.skip : test;
  const hint = 'Fake timers are on, so code that waits for a timer';

  testInCircus.each([
    ['a test', "test('banana', wait)"],
    ['a hook', "beforeEach(wait); test('banana', () => {})"],
  ])('are mentioned for %s', (_, code) => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        const wait = () => new Promise(resolve => setTimeout(resolve, 10));
        jest.useFakeTimers();
        ${code};
      `,
      'package.json': '{"jest": {"testTimeout": 100}}',
    });

    const {stderr, exitCode} = runJest(DIR);
    expect(stderr).toMatch('Exceeded timeout of 100 ms for a');
    expect(stderr).toMatch(hint);
    expect(exitCode).toBe(1);
  });

  testInCircus.each([
    ['are off', ''],
    ['leave `setTimeout` alone', "{doNotFake: ['setTimeout']}"],
    ['advance on their own', '{advanceTimers: true}'],
  ])('are not mentioned if they %s', (_, options) => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        ${options && `jest.useFakeTimers(${options});`}
        test('banana', () => new Promise(() => {}));
      `,
      'package.json': '{"jest": {"testTimeout": 100}}',
    });

    const {stderr, exitCode} = runJest(DIR);
    expect(stderr).toMatch('Exceeded timeout of 100 ms for a test.');
    expect(stderr).not.toMatch(hint);
    expect(exitCode).toBe(1);
  });

  testInCircus('do not hide a timeout when `setTimeout` throws', () => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        const realSetTimeout = setTimeout;
        afterEach(() => {
          globalThis.setTimeout = realSetTimeout;
        });
        test('banana', () => {
          const {proxy, revoke} = Proxy.revocable(setTimeout, {});
          globalThis.setTimeout = proxy;
          revoke();
          return new Promise(() => {});
        });
        test('next', () => {
          throw new Error('next test ran');
        });
      `,
      'package.json': '{"jest": {"testTimeout": 100}}',
    });

    const {stderr, exitCode} = runJest(DIR);
    expect(stderr).toMatch('Exceeded timeout of 100 ms for a test.');
    expect(stderr).toMatch('next test ran');
    expect(exitCode).toBe(1);
  });

  testInCircus('are not needed when `setTimeout` is missing', () => {
    writeFiles(DIR, {
      '__tests__/a-banana.js': `
        test('banana', () => {
          globalThis.setTimeout = undefined;
          return new Promise(() => {});
        });
      `,
      'package.json': '{"jest": {"testTimeout": 100}}',
    });

    const {stderr, exitCode} = runJest(DIR);
    expect(stderr).toMatch('Exceeded timeout of 100 ms for a test.');
    expect(exitCode).toBe(1);
  });
});
