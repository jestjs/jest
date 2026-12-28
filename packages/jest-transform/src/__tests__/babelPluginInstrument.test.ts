/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {type PluginItem, type PluginObj, transformSync} from '@babel/core';
import {fromObject} from 'convert-source-map';
import {readInitialCoverage} from 'istanbul-lib-instrument';
import babelPluginInstrument from '../babelPluginInstrument';

const filename = '/project/file.js';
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
