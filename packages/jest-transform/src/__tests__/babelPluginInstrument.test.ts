/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as os from 'os';
import * as path from 'path';
import {type PluginItem, type PluginObj, transformSync} from '@babel/core';
import {fromObject} from 'convert-source-map';
import * as fs from 'graceful-fs';
import {readInitialCoverage} from 'istanbul-lib-instrument';
import babelPluginInstrument from '../babelPluginInstrument';

const filename = path.resolve('project', 'file.js');
const map = (source: string) => ({
  file: 'file.js',
  mappings: 'AAAA',
  names: [],
  sources: [source],
  version: 3,
});

const instrument = (source: string, ...plugins: Array<PluginItem>) => {
  const {code} = transformSync(source, {
    babelrc: false,
    configFile: false,
    filename,
    plugins,
  })!;
  return {code, coverage: readInitialCoverage(code!)?.coverageData};
};

test('adds counters to the file', () => {
  const {code, coverage} = instrument(
    'const add = (a, b) => a + b;',
    babelPluginInstrument,
  );

  expect(code).toMatch(/cov_\w+\(\)\.f\[0\]\+\+/);
  expect(coverage).toMatchObject({f: {0: 0}, path: filename, s: {0: 0, 1: 0}});
  expect(coverage).not.toHaveProperty('inputSourceMap');
});

test('throws if another plugin already counts', () => {
  expect(() =>
    instrument(
      'const add = (a, b) => a + b;',
      babel => babelPluginInstrument(babel),
      babelPluginInstrument,
    ),
  ).toThrow('everything would be counted twice');
});

test.each([
  'added()',
  'cov_average()',
  'cov_average++',
  'cov_average.s++',
  'cov_average.s[0]++',
  'cov_average().s++',
  'cov_average().total[0]++',
  'cov_average()["s"][0]++',
  'cov.average().s[0]++',
  'average().s[0]++',
])('allows other plugins to add `%s`', added => {
  const extraPlugin: PluginItem = ({template}): PluginObj => ({
    visitor: {
      Program: {
        enter(path) {
          path.node.body.push(
            template.statement(added, {placeholderPattern: false})(),
          );
        },
      },
    },
  });

  const {coverage} = instrument('call();', extraPlugin, babelPluginInstrument);

  expect(coverage).toMatchObject({path: filename});
});

test('keeps the counters of a file that has them already', () => {
  const first = instrument('add(1, 2);', babelPluginInstrument);
  const second = instrument(first.code!, babelPluginInstrument);

  expect(second.code!.match(/\(\)\.s\[0\]\+\+/g)).toHaveLength(1);
  expect(second.coverage).toEqual(first.coverage);
});

test('reports the coverage of a linked file for the real one', () => {
  const directory = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jest-instrument-')),
  );
  try {
    const realFile = path.join(directory, 'real', 'file.js');
    fs.mkdirSync(path.dirname(realFile));
    fs.writeFileSync(realFile, '');
    // Windows needs no special permission for a junction.
    fs.symlinkSync(
      path.dirname(realFile),
      path.join(directory, 'link'),
      'junction',
    );

    const {code} = transformSync('call();', {
      babelrc: false,
      configFile: false,
      filename: path.join(directory, 'link', 'file.js'),
      plugins: [babelPluginInstrument],
    })!;

    expect(readInitialCoverage(code!)?.coverageData.path).toBe(realFile);
  } finally {
    fs.rmSync(directory, {recursive: true});
  }
});

test('works without a file name', () => {
  const {code} = transformSync('call();', {
    babelrc: false,
    configFile: false,
    plugins: [babelPluginInstrument],
  })!;

  expect(code).toContain('cov_');
});

test('follows the ignore hints of Istanbul', () => {
  const {code} = instrument(
    '/* istanbul ignore file */ call();',
    babelPluginInstrument,
  );

  expect(code).not.toContain('cov_');
});

test('shows the counters to the plugins after it', () => {
  let globals: Array<string> = [];
  const nextPlugin = (): PluginObj => ({
    visitor: {
      Program(path) {
        globals = Object.keys((path.scope as any).globals);
      },
    },
  });

  instrument('call();', babelPluginInstrument, nextPlugin);

  expect(globals).toEqual([expect.stringMatching(/^cov_/), 'call']);
});

test('gives every file its own counters', () => {
  const first = instrument('one();', babelPluginInstrument);
  const second = instrument('one(); two();', babelPluginInstrument);

  expect(Object.keys(first.coverage.s)).toHaveLength(1);
  expect(Object.keys(second.coverage.s)).toHaveLength(2);
});

describe('input source map', () => {
  const source = `call();\n${fromObject(map('inline.ts')).toComment()}`;

  test('is the one inside the file', () => {
    const {coverage} = instrument(source, babelPluginInstrument);

    expect(coverage.inputSourceMap.sources).toEqual(['inline.ts']);
  });

  test('is the `inputSourceMap` option if there is one', () => {
    const {coverage} = instrument(source, [
      babelPluginInstrument,
      {inputSourceMap: map('option.ts')},
    ]);

    expect(coverage.inputSourceMap.sources).toEqual(['option.ts']);
  });

  test('is not read from the file if the option is empty', () => {
    const {coverage} = instrument(source, [
      babelPluginInstrument,
      {inputSourceMap: null},
    ]);

    expect(coverage.inputSourceMap).toBeFalsy();
  });
});
