/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

jest.mock('exit-x').mock('graceful-fs').mock('../generateEmptyCoverage');

const globalConfig = {collectCoverage: true};
const config = {};
const context = {};
const workerOptions = {config, context, globalConfig, path: 'banana.js'};

let fs;
let generateEmptyCoverage;
let worker;

beforeEach(() => {
  jest.resetModules();

  fs = require('graceful-fs');
  generateEmptyCoverage = require('../generateEmptyCoverage').default;
  worker = require('../CoverageWorker').worker;
});

test('resolves to the result of generateEmptyCoverage upon success', async () => {
  expect.assertions(3);

  const validJS = 'function(){}';

  fs.readFileSync.mockImplementation(() => validJS);
  generateEmptyCoverage.mockImplementation(() => 42);

  const result = await worker(workerOptions);

  expect(generateEmptyCoverage).toHaveBeenCalledWith(
    expect.any(Function),
    'banana.js',
    globalConfig,
    config,
    undefined,
    undefined,
  );

  expect(generateEmptyCoverage.mock.calls[0][0]()).toBe(validJS);
  expect(result).toBe(42);
});

test('throws errors on invalid JavaScript', async () => {
  expect.assertions(1);

  generateEmptyCoverage.mockImplementation(() => {
    throw new Error('SyntaxError');
  });

  // We intentionally expect the worker to fail!
  try {
    await worker(workerOptions);
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
  }
});

describe('uncaught errors', () => {
  const uncaught = () => process.listeners('uncaughtException');

  test('are left to the main process without a worker', () => {
    const before = uncaught();
    jest.isolateModules(() => {
      require('../CoverageWorker');
    });

    expect(uncaught()).toEqual(before);
  });

  test.each([
    ['the stack', Object.assign(new Error('boom'), {stack: 'the stack'})],
    ['no stack', 'no stack'],
  ])('are logged by a worker before it exits: %s', (message, error) => {
    const exit = require('exit-x').default ?? require('exit-x');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const before = uncaught();
    require('../CoverageWorker').setup();
    const added = uncaught().filter(listener => !before.includes(listener));

    expect(added).toHaveLength(1);
    process.off('uncaughtException', added[0]);
    added[0](error);

    expect(console.error).toHaveBeenCalledWith(message);
    expect(exit).toHaveBeenCalledWith(1);
    console.error.mockRestore();
  });
});
