/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {
  type Test,
  type TestContext,
  createEmptyTestResult,
} from '@jest/test-result';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import ShardWriter from '../ShardWriter';
import readShards from '../readShards';

let directory: string;
let context: TestContext;
let test1: Test;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-shard-writer-'));
  context = {
    config: makeProjectConfig({rootDir: directory}),
  } as TestContext;
  test1 = {context, path: path.join(directory, 'a.test.js')};
});

afterEach(() => {
  fs.rmSync(directory, {force: true, recursive: true});
});

const getConfig = (): Config.GlobalConfig => ({
  ...makeGlobalConfig({rootDir: directory}),
  saveShard: 'results',
  shard: {shardCount: 1, shardIndex: 1},
  shardDirectory: directory,
});

const createWriter = () => {
  const writer = new ShardWriter(getConfig(), [context]);
  writer.open([test1], {});
  return writer;
};

const SUMMARY = {bailed: false, duration: 1};

test('every call of `commit` waits until the file is saved', async () => {
  const writer = createWriter();
  writer.end(SUMMARY);

  const first = writer.commit();
  await writer.commit();

  expect(fs.readdirSync(directory)).toEqual(['shard-1-1.jsonl.gz']);
  await first;
});

test('a failed write fails `commit`, and leaves no file', async () => {
  const writer = createWriter();

  writer.onTestFileResult(test1, {
    ...createEmptyTestResult(),
    // @ts-expect-error: a custom runner can return values that JSON lacks
    leaks: 1n,
  });
  writer.end(SUMMARY);

  await expect(writer.commit()).rejects.toThrow(
    /Could not save the shard to .*shard-1-1\.jsonl\.gz: .*BigInt/,
  );
  expect(fs.readdirSync(directory)).toEqual([]);
});

test('leaves out a test file that finishes after the coverage is saved', async () => {
  const config: Config.GlobalConfig = {
    ...getConfig(),
    collectCoverage: true,
    saveShard: 'all',
  };
  const writer = new ShardWriter(config, [context]);
  const test2 = {context, path: path.join(directory, 'b.test.js')};
  writer.open([test1, test2], {});
  writer.onTestFileResult(test1, createEmptyTestResult());
  writer.saveCoverage([]);
  writer.onTestFileResult(test2, createEmptyTestResult());
  writer.end({bailed: true, duration: 1});
  await writer.commit();

  const {events} = await readShards(config, [context]);

  expect(events.map(({test}) => test.path)).toEqual([test1.path]);
});

test('saves open handles as errors', async () => {
  const writer = createWriter();
  writer.end(SUMMARY);
  await writer.commit([new Error('TCPSERVERWRAP')]);

  const {openHandles} = await readShards(getConfig(), [context]);

  expect(openHandles).toEqual([new Error('TCPSERVERWRAP')]);
});

test('saves the changed files without coverage', async () => {
  const changedFiles = new Set([path.join(directory, 'a.js')]);
  const sourcesRelatedToTestsInChangedFiles = new Set([
    path.join(directory, 'b.js'),
  ]);
  const writer = new ShardWriter(getConfig(), [context]);
  writer.open([test1], {changedFiles, sourcesRelatedToTestsInChangedFiles});
  writer.end(SUMMARY);
  await writer.commit();

  expect(await readShards(getConfig(), [context])).toMatchObject({
    changedFiles,
    sourcesRelatedToTestsInChangedFiles,
  });
});
