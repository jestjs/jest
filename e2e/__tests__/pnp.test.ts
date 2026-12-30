/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {runYarnInstall} from '../Utils';
import {json as runWithJson} from '../runJest';

const DIR = path.resolve(__dirname, '..', 'pnp');
const realPath = path.join(DIR, 'packages', 'peer-dependent', 'index.js');
const env = {
  YARN_ENABLE_GLOBAL_CACHE: 'false',
  YARN_NODE_LINKER: 'pnp',
};
const options = {env, nodeOptions: `--require ${DIR}/.pnp.cjs`};

beforeAll(() => {
  runYarnInstall(DIR, env);
});

it.each(['babel', 'v8'])(
  'merges real and virtual paths in %s coverage',
  coverageProvider => {
    const {json} = runWithJson(
      DIR,
      [
        '--no-cache',
        '--runInBand',
        '--coverage',
        '--coverageReporters=json',
        '--collectCoverageFrom=**/peer-dependent/index.js',
        `--coverageProvider=${coverageProvider}`,
      ],
      options,
    );

    expect(json.success).toBe(true);
    expect(json.numTotalTestSuites).toBe(3);
    expect(Object.keys(json.coverageMap ?? {})).toEqual([realPath]);
    expect(json.coverageMap).toMatchObject({[realPath]: {f: {0: 2}}});
  },
);

it('merges real and virtual paths with default coverage options', () => {
  const {json} = runWithJson(DIR, ['--no-cache', '--coverage'], options);

  expect(json.success).toBe(true);
  expect(json.numTotalTestSuites).toBe(3);
  expect(Object.keys(json.coverageMap ?? {})).not.toContainEqual(
    expect.stringContaining(`${path.sep}__virtual__${path.sep}`),
  );
  expect(json.coverageMap).toMatchObject({[realPath]: {f: {0: 2}}});
});
