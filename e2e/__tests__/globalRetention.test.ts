/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {cleanup, createEmptyPackage, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'globalRetention.test');

beforeEach(() => {
  cleanup(DIR);
  createEmptyPackage(DIR);
});

afterAll(() => cleanup(DIR));

test('overwriting a global releases its old value', () => {
  writeFiles(path.resolve(DIR, '__tests__'), {
    'global-retention.test.js': `
      test('overwriting a global releases its old value', () => {
        const {setFlagsFromString} = require('v8');
        const {runInNewContext} = require('vm');
        setFlagsFromString('--expose-gc');
        const gc = runInNewContext('gc');
        if (typeof gc !== 'function') throw new Error('Could not expose gc');

        const afterGcMiB = [];
        for (let index = 0; index < 24; index++) {
          globalThis.__retentionProbe = {values: new Array(500_000).fill(index)};
          globalThis.__retentionProbe = undefined;
          gc();
          afterGcMiB.push(Math.round(process.memoryUsage().heapUsed / 2 ** 20));
        }

        expect(afterGcMiB.at(-1) - afterGcMiB[0]).toBeLessThan(20);
      });
    `,
  });

  const {exitCode} = runJest(DIR, ['--runInBand', '--no-cache'], {
    nodeOptions: '--max-old-space-size=256',
  });

  expect(exitCode).toBe(0);
});
