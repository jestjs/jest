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

test('prints a file diff when lastModified throws on a mock', () => {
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

test.each([
  ['File', () => new File([], 'file.txt', {lastModified: 0})],
  ['Blob', () => new Blob()],
] as const)('only shows mismatched properties in a %s diff', (_, create) => {
  const expected = Object.assign(create(), {
    id: expect.any(Number),
    path: 'a.txt',
  });
  const received = Object.assign(create(), {id: 123, path: 'b.txt'});

  const diff = printDiffOrStringify(
    expected,
    received,
    'Expected',
    'Received',
    false,
  );

  expect(diff).toContain('a.txt');
  expect(diff).toContain('b.txt');
  expect(diff).toContain('"id": Any<Number>');
  expect(diff).not.toContain('"id": 123');
  expect(received.id).toBe(123);
});
