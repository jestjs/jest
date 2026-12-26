/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

import {equals, getObjectSubset, subsetEquality} from '../';

describe('subsetEquality()', () => {
  test('compares URLs by href', () => {
    const url = new URL('https://jestjs.io/docs');

    expect(subsetEquality(url, new URL('https://jestjs.io/docs'))).toBe(true);
    expect(subsetEquality(url, new URL('https://jestjs.io/blog'))).toBe(false);
  });

  test('compares blobs by size and type', () => {
    const blob = new Blob(['a'], {type: 'text/plain'});

    expect(subsetEquality(blob, new Blob(['a'], {type: 'text/plain'}))).toBe(
      true,
    );
    expect(subsetEquality(blob, new Blob(['bb'], {type: 'text/plain'}))).toBe(
      false,
    );
    expect(subsetEquality(blob, new Blob(['a'], {type: 'image/png'}))).toBe(
      false,
    );
  });

  test('compares files by name, size and type', () => {
    const file = new File(['a'], 'a.txt', {type: 'text/plain'});

    expect(
      subsetEquality(file, new File(['a'], 'a.txt', {type: 'text/plain'})),
    ).toBe(true);
    expect(
      subsetEquality(file, new File(['a'], 'b.txt', {type: 'text/plain'})),
    ).toBe(false);
    expect(
      subsetEquality(file, new File(['bb'], 'a.txt', {type: 'text/plain'})),
    ).toBe(false);
    expect(
      subsetEquality(file, new File(['a'], 'a.txt', {type: 'image/png'})),
    ).toBe(false);
  });

  test('propagates errors from own getters', () => {
    const subset = {
      get name() {
        throw new TypeError('cannot read name');
      },
    };

    expect(() => subsetEquality({}, subset)).toThrow('cannot read name');
    expect(() => subsetEquality(new File([], 'a.txt'), subset)).toThrow(
      'cannot read name',
    );
  });

  test('ignores properties that were only added to the received file', () => {
    const file = new File(['a'], 'a.txt');
    const fileWithPath = Object.assign(new File(['a'], 'a.txt'), {path: 'x'});

    expect(subsetEquality(fileWithPath, file)).toBe(true);
    expect(subsetEquality(file, fileWithPath)).toBe(false);
  });

  test('matches a plain object against the properties of a file', () => {
    const file = new File(['a'], 'a.txt');

    expect(subsetEquality(file, {name: 'a.txt'})).toBe(true);
    expect(subsetEquality(file, {name: 'b.txt'})).toBe(false);
  });
});

test('compares added properties even when both files have unreadable metadata', () => {
  const a = Object.assign(Object.create(File.prototype), {path: 'a.txt'});
  const b = Object.assign(Object.create(File.prototype), {path: 'a.txt'});

  expect(equals(a, b)).toBe(true);
  expect(subsetEquality(a, b)).toBe(true);

  b.path = 'b.txt';
  expect(equals(a, b)).toBe(false);
  expect(subsetEquality(a, b)).toBe(false);
});

test('does not equate an unreadable file name with a readable one', () => {
  const a = Object.create(File.prototype);
  const b = Object.create(File.prototype, {name: {value: 'b.txt'}});

  expect(equals(a, b)).toBe(false);
  expect(subsetEquality(a, b)).toBe(false);
});

test('getObjectSubset skips unreadable file metadata when preparing a diff', () => {
  const mock = Object.assign(Object.create(File.prototype), {path: 'a.txt'});

  expect(getObjectSubset({name: 'b.txt', path: 'b.txt'}, mock)).toEqual({
    path: 'b.txt',
  });
});
