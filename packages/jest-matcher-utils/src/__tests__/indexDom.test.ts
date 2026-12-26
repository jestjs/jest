/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

import {printDiffOrStringify, stringify} from '../';

test('stringify() prints the state of a file', () => {
  expect(stringify([new File(['a'], 'a.png')])).toBe(
    '[File {"name": "a.png", "size": 1, "type": ""}]',
  );
});

test('prints a file diff without reading lastModified on a mock', () => {
  const mock = Object.create(File.prototype, {
    name: {value: 'mock.txt'},
    size: {value: 0},
    type: {value: ''},
  });
  const file = new File([], 'real.txt');

  const diff = printDiffOrStringify(mock, file, 'Expected', 'Received', false);
  expect(diff).toContain('mock.txt');
  expect(diff).toContain('real.txt');
});
