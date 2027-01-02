/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import {resolve} from 'path';
import {cleanup, run, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = resolve(tmpdir(), 'exit-after-open-handles');
const JEST_CLI = resolve(__dirname, '../../packages/jest-cli');
const EXIT_MESSAGE = 'Jest is exiting with code';

beforeEach(() => {
  cleanup(DIR);
  writeFiles(DIR, {
    '__tests__/failing.test.js': `
      setInterval(() => {}, 1000);
      test('fails', () => { throw new Error('failed'); });
    `,
    '__tests__/passing.test.js': `
      setInterval(() => {}, 1000);
      test('passes', () => {});
    `,
    // Exits with 1 if Jest schedules its own exit after the warning.
    'caller.js': `
      const warn = console.warn;
      console.warn = (...args) => {
        warn(...args);
        if (!String(args[0]).includes('Jest did not exit')) return;
        const originalSetTimeout = globalThis.setTimeout;
        globalThis.setTimeout = (callback, delay, ...rest) => {
          if (delay === 10_000) process.exit(1);
          return originalSetTimeout(callback, delay, ...rest);
        };
        setImmediate(() => process.exit(0));
      };
      require(${JSON.stringify(JEST_CLI)}).run(['passing']);
    `,
    'package.json': JSON.stringify({
      jest: {
        openHandlesTimeout: 50,
        testEnvironment: 'node',
        testFailureExitCode: 7,
      },
    }),
    // Shortens the wait between the warning and the exit.
    'shortenDelay.js': `
      const originalSetTimeout = globalThis.setTimeout;
      globalThis.setTimeout = (callback, delay, ...args) =>
        originalSetTimeout(callback, delay === 10_000 ? 50 : delay, ...args);
    `,
  });
});

afterEach(() => cleanup(DIR));

test.each([
  ['passing', 0],
  ['failing', 7],
])('exits a %s run that open handles keep alive', (name, code) => {
  const {exitCode, stderr} = runJest(DIR, [name], {
    nodeOptions: '--require ./shortenDelay.js',
    timeout: 30_000,
  });

  expect(stderr).toContain('Jest did not exit 0.05 seconds after');
  expect(stderr).toContain(`${EXIT_MESSAGE} ${code}`);
  expect(exitCode).toBe(code);
});

// Guards callers that go on with other work after `run()`.
test('does not exit when `run()` is called from a script', () => {
  const {stderr} = run('node caller.js', DIR);

  expect(stderr).toContain('Jest did not exit 0.05 seconds after');
});
