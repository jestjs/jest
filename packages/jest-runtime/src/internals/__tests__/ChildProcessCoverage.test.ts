/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import * as fs from 'graceful-fs';
import {ChildProcessCoverage} from '../ChildProcessCoverage';

jest.mock('graceful-fs', () => {
  const actual =
    jest.requireActual<typeof import('graceful-fs')>('graceful-fs');
  return {...actual, rmSync: jest.fn(actual.rmSync)};
});

const code = 'module.exports = 1;\n';
const collectAll = () => true;

let projectDirectory: string;
let filename: string;
let url: string;
let originalDirectory: string | undefined;

beforeEach(() => {
  originalDirectory = process.env.NODE_V8_COVERAGE;
  delete process.env.NODE_V8_COVERAGE;
  projectDirectory = fs.mkdtempSync(path.join(tmpdir(), 'child-coverage-'));
  filename = path.join(projectDirectory, 'file.js');
  url = pathToFileURL(filename).href;
  fs.writeFileSync(filename, code);
});

afterEach(() => {
  if (originalDirectory === undefined) {
    delete process.env.NODE_V8_COVERAGE;
  } else {
    process.env.NODE_V8_COVERAGE = originalDirectory;
  }
  fs.rmSync(projectDirectory, {force: true, recursive: true});
});

const script = (scriptUrl: string, endOffset: number) => ({
  functions: [
    {
      functionName: '',
      isBlockCoverage: true,
      ranges: [{count: 1, endOffset, startOffset: 0}],
    },
  ],
  scriptId: '1',
  url: scriptUrl,
});

function writeReport(content: unknown, name = 'coverage-1.json'): string {
  const directory = process.env.NODE_V8_COVERAGE!;
  fs.mkdirSync(directory, {recursive: true});
  fs.writeFileSync(
    path.join(directory, name),
    typeof content === 'string' ? content : JSON.stringify(content),
  );
  return directory;
}

describe('ChildProcessCoverage', () => {
  test('returns the coverage of every process and removes the directory', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    writeReport({result: [script(url, code.length)]}, 'coverage-1.json');
    const directory = writeReport(
      {result: [script('node:fs', 1), script(url, code.length)]},
      'coverage-2.json',
    );

    const expected = {
      codeTransformResult: undefined,
      result: {...script(url, code.length), url: filename},
    };
    expect(coverage.stop(collectAll)).toEqual([expected, expected]);
    expect(process.env.NODE_V8_COVERAGE).toBeUndefined();
    expect(fs.existsSync(directory)).toBe(false);
  });

  test('returns nothing if no process was started', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    expect(coverage.stop(collectAll)).toEqual([]);
  });

  test('keeps the directory of a tool that already collects coverage', () => {
    process.env.NODE_V8_COVERAGE = path.join(projectDirectory, 'other-tool');
    const coverage = new ChildProcessCoverage();
    coverage.start();
    const directory = writeReport({result: [script(url, code.length)]});

    expect(coverage.stop(collectAll)).toEqual([]);
    expect(process.env.NODE_V8_COVERAGE).toBe(directory);
    expect(fs.readdirSync(directory)).toEqual(['coverage-1.json']);
  });

  test('leaves out files that the filter rejects or that are gone', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    writeReport({
      result: [script(url, code.length), script(`${url}.deleted`, 1)],
    });
    const filter = jest.fn((file: string) => file !== filename);

    expect(coverage.stop(filter)).toEqual([]);
    expect(filter).toHaveBeenCalledWith(filename);
  });

  test('accepts code that Node stripped the types from', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    const suffix = `\n\n//# sourceURL=${url}`;
    writeReport({result: [script(url, code.length + suffix.length)]});

    expect(coverage.stop(collectAll)).toHaveLength(1);
  });

  test('leaves out compiled code without a source map', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    writeReport({
      result: [script(url, 500)],
      'source-map-cache': {[url]: {data: null, lineLengths: [500]}},
    });

    expect(coverage.stop(collectAll)).toEqual([]);
  });

  test('restores the line lengths and source map of compiled code', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    const sourceMap = {mappings: ';AAAA', names: [], sources: [filename]};
    writeReport({
      result: [script(url, 31)],
      'source-map-cache': {[url]: {data: sourceMap, lineLengths: [11, 19]}},
    });

    const [{codeTransformResult}] = coverage.stop(collectAll);
    const lines = codeTransformResult!.code.split('\n');
    expect(lines.slice(0, -1).map(line => line.length)).toEqual([11, 19]);
    const encodedMap = lines.at(-1)!.split('base64,', 2)[1];
    expect(JSON.parse(Buffer.from(encodedMap, 'base64').toString())).toEqual(
      sourceMap,
    );
    expect(codeTransformResult!.originalCode).toBe(code);
  });

  test('returns the coverage if the directory cannot be removed', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    const directory = writeReport({result: [script(url, code.length)]});
    jest.mocked(fs.rmSync).mockImplementationOnce(() => {
      throw new Error('ENOTEMPTY');
    });

    expect(coverage.stop(collectAll)).toHaveLength(1);
    fs.rmSync(directory, {recursive: true});
  });

  test('accepts a script that Node reports by its path', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    const suffix = `\n\n//# sourceURL=${filename}`;
    writeReport({result: [script(filename, code.length + suffix.length)]});

    expect(coverage.stop(collectAll)).toHaveLength(1);
  });

  test('marks compiled code without mappings as not executable', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    const sourceMap = {mappings: ';;', names: [], sources: [filename]};
    writeReport({
      result: [script(url, 31)],
      'source-map-cache': {[url]: {data: sourceMap, lineLengths: [11, 19]}},
    });

    const [{codeTransformResult}] = coverage.stop(collectAll);
    const lines = codeTransformResult!.code.split('\n').slice(0, -1);
    expect(lines).toEqual([' '.repeat(11), ' '.repeat(19)]);
  });

  test.each(['with', 'without'])(
    'removes a directory that a later process creates again, %s reports before',
    reports => {
      const coverage = new ChildProcessCoverage();
      coverage.start();
      const directory = process.env.NODE_V8_COVERAGE!;
      if (reports === 'with') {
        writeReport({result: [script(url, code.length)]});
      }
      coverage.stop(collectAll);
      fs.mkdirSync(directory, {recursive: true});

      coverage.cleanup();
      expect(fs.existsSync(directory)).toBe(false);
    },
  );

  test('ignores an incomplete report', () => {
    const coverage = new ChildProcessCoverage();
    coverage.start();
    writeReport('{"result":[');
    writeReport({result: [script(url, code.length)]}, 'coverage-2.json');

    expect(coverage.stop(collectAll)).toHaveLength(1);
  });
});
