/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

import {subsetEquality} from '../';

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
