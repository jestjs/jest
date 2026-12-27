/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runInNewContext} from 'node:vm';
import {createInstrumenter} from 'istanbul-lib-instrument';
import {copyCoverage} from '../copyCoverage';

const createCoverage = (setup = '') => {
  const instrumented = createInstrumenter({esModules: false}).instrumentSync(
    'function sign(number) { return number < 0 ? -1 : 1; } sign(1);',
    '/sign.js',
  );
  const context: {__coverage__?: any} = {};
  runInNewContext(`${setup}\n${instrumented}`, context);
  return context.__coverage__;
};

// Every object and array in `value`, including `value`.
const getObjects = (value: unknown): Array<object> =>
  typeof value === 'object' && value !== null
    ? [value, ...Object.values(value).flatMap(getObjects)]
    : [];

describe('copyCoverage', () => {
  it('returns undefined without coverage', () => {
    expect(copyCoverage(undefined)).toBeUndefined();
  });

  it('copies everything', () => {
    const coverage = createCoverage();
    coverage['/sign.js'].inputSourceMap = {file: null, sources: ['sign.ts']};

    expect(copyCoverage(coverage)).toStrictEqual(structuredClone(coverage));
  });

  it('is not affected by changes to built-in prototypes', () => {
    const coverage = createCoverage(`
      Object.prototype.inherited = {};
      Array.prototype[Symbol.iterator] = () => { throw new Error('mocked'); };
      Array.prototype.map = () => [];
    `);

    expect(JSON.stringify(copyCoverage(coverage))).toBe(
      JSON.stringify(createCoverage()),
    );
  });

  it('shares no objects with the test environment', () => {
    const coverage = createCoverage();
    const objects = new Set(getObjects(coverage));
    const copies = getObjects(copyCoverage(coverage));

    expect(copies).toHaveLength(objects.size);
    expect(copies.filter(copy => objects.has(copy))).toEqual([]);
    // Not even their prototypes, which would keep the environment in memory.
    for (const copy of copies) {
      expect([Object.prototype, Array.prototype]).toContain(
        Object.getPrototypeOf(copy),
      );
    }
  });
});
