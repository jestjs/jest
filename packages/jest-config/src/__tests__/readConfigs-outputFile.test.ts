/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config} from '@jest/types';
import {readConfigs} from '../';

describe('--outputFile', () => {
  const readWith = (
    argv: Partial<Config.Argv>,
    config: Config.InitialOptions = {},
  ) =>
    readConfigs(
      {
        config: JSON.stringify({rootDir: __dirname, ...config}),
        outputFile: 'results.json',
        ...argv,
      } as Config.Argv,
      [process.cwd()],
    );

  test.each([{}, {json: false}, {collectTests: true}])(
    'throws with only %j',
    async argv => {
      await expect(readWith(argv)).rejects.toThrow(
        'The --outputFile option only works together with --json or --listTests.',
      );
    },
  );

  test.each([
    [{json: true}, {}],
    [{listTests: true}, {}],
    [{}, {listTests: true}],
  ])('works with %j and the config %j', async (argv, config) => {
    const {globalConfig} = await readWith(argv, config);

    expect(globalConfig.outputFile).toBe('results.json');
  });

  test.each([{}, {json: true}, {listTests: true}])(
    'throws for an empty name with %j',
    async argv => {
      await expect(readWith({...argv, outputFile: ''})).rejects.toThrow(
        'The --outputFile option needs the name of a file.',
      );
    },
  );

  test('is ignored in the config', async () => {
    const {globalConfig} = await readWith(
      {outputFile: undefined},
      {outputFile: 'results.json'},
    );

    expect(globalConfig.json).toBe(false);
  });
});
