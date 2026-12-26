/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {makeProjectConfig} from '@jest/test-utils';
import * as transform from '@jest/transform';
import {
  type SnapshotResolver,
  buildSnapshotResolver,
} from '../SnapshotResolver';

jest.mock('@jest/transform', () => ({
  __esModule: true,
  ...jest.requireActual<typeof import('@jest/transform')>('@jest/transform'),
}));

describe('defaults', () => {
  let snapshotResolver: SnapshotResolver;
  const projectConfig = makeProjectConfig({
    rootDir: 'default',
    // snapshotResolver: null,
  });

  beforeEach(async () => {
    snapshotResolver = await buildSnapshotResolver(projectConfig);
  });

  it('returns cached object if called multiple times', async () => {
    await expect(buildSnapshotResolver(projectConfig)).resolves.toBe(
      snapshotResolver,
    );
  });

  it('resolveSnapshotPath()', () => {
    expect(snapshotResolver.resolveSnapshotPath('/abc/cde/a.test.js')).toBe(
      path.join('/abc', 'cde', '__snapshots__', 'a.test.js.snap'),
    );
  });

  it('resolveTestPath()', () => {
    expect(
      snapshotResolver.resolveTestPath('/abc/cde/__snapshots__/a.test.js.snap'),
    ).toBe(path.resolve('/abc/cde/a.test.js'));
  });
});

describe('loading transformers', () => {
  const createTranspilingRequire = jest.spyOn(
    transform,
    'createTranspilingRequire',
  );

  beforeEach(() => {
    createTranspilingRequire.mockClear();
  });

  it('does not load them for the default resolver', async () => {
    await buildSnapshotResolver(
      makeProjectConfig({rootDir: 'default-without-transformers'}),
    );

    expect(createTranspilingRequire).not.toHaveBeenCalled();
  });

  it('loads them for a custom resolver', async () => {
    const config = makeProjectConfig({
      rootDir: 'custom-with-transformers',
      snapshotResolver: path.join(
        __dirname,
        'fixtures',
        'customSnapshotResolver.js',
      ),
    });

    await buildSnapshotResolver(config);

    expect(createTranspilingRequire).toHaveBeenCalledTimes(1);
    expect(createTranspilingRequire).toHaveBeenCalledWith(config);
  });

  it('does not load them for a custom resolver that is cached', async () => {
    const config = makeProjectConfig({
      rootDir: 'custom-cached',
      snapshotResolver: path.join(
        __dirname,
        'fixtures',
        'customSnapshotResolver.js',
      ),
    });
    const resolver = await buildSnapshotResolver(config);
    createTranspilingRequire.mockClear();

    await expect(buildSnapshotResolver(config)).resolves.toBe(resolver);
    expect(createTranspilingRequire).not.toHaveBeenCalled();
  });
});

describe('custom resolver in project config', () => {
  let snapshotResolver: SnapshotResolver;
  const customSnapshotResolverFile = path.join(
    __dirname,
    'fixtures',
    'customSnapshotResolver.js',
  );
  const projectConfig = makeProjectConfig({
    rootDir: 'custom1',
    snapshotResolver: customSnapshotResolverFile,
  });

  beforeEach(async () => {
    snapshotResolver = await buildSnapshotResolver(projectConfig);
  });

  it('returns cached object if called multiple times', async () => {
    await expect(buildSnapshotResolver(projectConfig)).resolves.toBe(
      snapshotResolver,
    );
  });

  it('resolveSnapshotPath()', () => {
    expect(
      snapshotResolver.resolveSnapshotPath(
        path.resolve('/abc/cde/__tests__/a.test.js'),
      ),
    ).toBe(path.resolve('/abc/cde/__snapshots__/a.test.js.snap'));
  });

  it('resolveTestPath()', () => {
    expect(
      snapshotResolver.resolveTestPath(
        path.resolve('/abc', 'cde', '__snapshots__', 'a.test.js.snap'),
      ),
    ).toBe(path.resolve('/abc/cde/__tests__/a.test.js'));
  });
});

describe('malformed custom resolver in project config', () => {
  const newProjectConfig = (filename: string) => {
    const customSnapshotResolverFile = path.join(
      __dirname,
      'fixtures',
      filename,
    );
    return makeProjectConfig({
      rootDir: 'missing-resolveSnapshotPath',
      snapshotResolver: customSnapshotResolverFile,
    });
  };

  it('missing resolveSnapshotPath throws ', async () => {
    const projectConfig = newProjectConfig(
      'customSnapshotResolver-missing-resolveSnapshotPath.js',
    );
    await expect(
      buildSnapshotResolver(projectConfig),
    ).rejects.toThrowErrorMatchingSnapshot();
  });

  it('missing resolveTestPath throws ', async () => {
    const projectConfig = newProjectConfig(
      'customSnapshotResolver-missing-resolveTestPath.js',
    );
    await expect(
      buildSnapshotResolver(projectConfig),
    ).rejects.toThrowErrorMatchingSnapshot();
  });

  it('missing testPathForConsistencyCheck throws ', async () => {
    const projectConfig = newProjectConfig(
      'customSnapshotResolver-missing-test-path-for-consistency-check.js',
    );
    await expect(
      buildSnapshotResolver(projectConfig),
    ).rejects.toThrowErrorMatchingSnapshot();
  });

  it('inconsistent functions throws ', async () => {
    const projectConfig = newProjectConfig(
      'customSnapshotResolver-inconsistent-fns.js',
    );
    await expect(
      buildSnapshotResolver(projectConfig),
    ).rejects.toThrowErrorMatchingSnapshot();
  });
});
