/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createEmptyTestResult} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import runTest from '../runTest';
import {setup, worker} from '../testWorker';

jest.mock('../runTest');

test('sends the coverage locations of a file once', async () => {
  const range = {end: {column: 9, line: 1}, start: {column: 0, line: 1}};
  const file = {
    b: {},
    branchMap: {},
    f: {},
    fnMap: {},
    hash: 'abc',
    path: '/a.js',
    s: {0: 1},
    statementMap: {0: range},
  };
  jest.mocked(runTest).mockResolvedValue({
    ...createEmptyTestResult(),
    coverage: {'/a.js': file},
  });
  const config = makeProjectConfig({id: 'project', rootDir: __dirname});
  await setup({
    serializableResolvers: [
      {
        config,
        serializableModuleMap: {
          duplicates: [],
          map: [],
          mocks: [],
          rootDir: __dirname,
        },
      },
    ],
  });
  const runFile = () =>
    worker({
      config,
      context: {},
      globalConfig: makeGlobalConfig(),
      path: '/a.test.js',
    });

  expect((await runFile()).coverage).toEqual({'/a.js': file});
  expect((await runFile()).coverage).toEqual({
    '/a.js': {...file, branchMap: null, fnMap: null, statementMap: null},
  });
});
