/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'child_process';

test('creating a haste map does not load `jest-snapshot`', () => {
  // `jest-snapshot` is already loaded in the process that runs this test.
  const {status, stdout, stderr} = spawnSync(
    process.execPath,
    [
      '-e',
      `
        const Runtime = require(process.argv[1]).default;
        require('jest-haste-map').default.create = () => Promise.resolve({});
        Runtime.createHasteMap({
          cacheDirectory: '/tmp/fake-jest-cache',
          haste: {},
          id: 'startup-deps-probe',
          moduleFileExtensions: ['js', 'json'],
          modulePathIgnorePatterns: [],
          rootDir: '/tmp/fake-jest-root',
          roots: ['/tmp/fake-jest-root'],
        }).then(() => {
          const loaded = Object.keys(require.cache).map(key =>
            key.replaceAll('\\\\', '/'),
          );
          console.log(
            JSON.stringify(
              loaded.filter(key => key.includes('/jest-snapshot/')),
            ),
          );
        });
      `,
      require.resolve('jest-runtime'),
    ],
    {cwd: __dirname, encoding: 'utf8'},
  );

  expect(stderr).toBe('');
  expect(status).toBe(0);
  expect(JSON.parse(stdout)).toEqual([]);
});
