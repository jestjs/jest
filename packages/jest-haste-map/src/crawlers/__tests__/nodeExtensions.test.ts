/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {createEmptyMap} from '../../lib/util';
import {nodeCrawl} from '../node';

let root: string;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'jest-crawl-')));
});

afterEach(() => {
  fs.rmSync(root, {force: true, recursive: true});
});

const crawl = async (enableSymlinks: boolean) => {
  const {hasteMap} = await nodeCrawl({
    computeSha1: false,
    console,
    data: createEmptyMap(),
    enableSymlinks,
    extensions: ['js'],
    forceNodeFilesystemAPI: true,
    ignore: () => false,
    retainAllFiles: false,
    rootDir: root,
    roots: [root],
    watchmanSockname: undefined,
  });
  return hasteMap.files.keys().toArray();
};

test('finds only files with the given extensions', async () => {
  fs.writeFileSync(path.join(root, 'a.js'), '');
  fs.writeFileSync(path.join(root, 'b.png'), '');

  await expect(crawl(false)).resolves.toEqual(['a.js']);
});

test('leaves out a link to a directory that is named like a file', async () => {
  fs.writeFileSync(path.join(root, 'a.js'), '');
  fs.mkdirSync(path.join(root, 'directory'));
  // Windows only lets everyone create junctions.
  fs.symlinkSync(
    path.join(root, 'directory'),
    path.join(root, 'link.js'),
    'junction',
  );

  await expect(crawl(true)).resolves.toEqual(['a.js']);
});
