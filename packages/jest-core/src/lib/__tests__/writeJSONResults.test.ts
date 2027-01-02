/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {Writable} from 'node:stream';
import type {WriteStream} from 'node:tty';
import * as fs from 'graceful-fs';
import {makeEmptyAggregatedTestResult} from '@jest/test-result';
import writeJSONResults from '../writeJSONResults';

const results = {...makeEmptyAggregatedTestResult(), numPassedTests: 3};

let output: string;
const outputStream = new Writable({
  write(chunk, _encoding, callback) {
    output += chunk;
    callback();
  },
}) as WriteStream;

beforeEach(() => {
  output = '';
});

test('writes the JSON to stdout', () => {
  const stdoutWrite = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

  try {
    writeJSONResults(results, undefined, outputStream);

    expect(stdoutWrite).toHaveBeenCalledTimes(1);
    const written = String(stdoutWrite.mock.calls[0][0]);
    expect(written).toMatch(/\}\n$/);
    expect(JSON.parse(written)).toMatchObject({numPassedTests: 3});
    expect(output).toBe('');
  } finally {
    stdoutWrite.mockRestore();
  }
});

test('writes the JSON to `outputFile` and prints its path', () => {
  const directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-json-results-'));
  const outputFile = path.join(directory, 'results.json');

  try {
    writeJSONResults(results, outputFile, outputStream);

    const written = fs.readFileSync(outputFile, 'utf8');
    expect(written).toMatch(/\}\n$/);
    expect(JSON.parse(written)).toMatchObject({numPassedTests: 3});
    expect(output).toMatch(/^Test results written to: .*results\.json\n$/);
  } finally {
    fs.rmSync(directory, {force: true, recursive: true});
  }
});
