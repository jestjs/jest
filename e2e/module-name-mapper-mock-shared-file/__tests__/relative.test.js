/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('../image1.png', () => 'one');
jest.mock('../image2.png', () => 'two');
jest.mock('../image1.gif', () => 'one');
jest.mock('../image2.gif', () => 'two');

test('each relative path has its own mock', () => {
  expect(require('../image1.png')).toBe('one');
  expect(require('../image2.png')).toBe('two');
  expect(require('../image3.png')).toBe('stub');
});

test('each relative path has its own mock when the entry has several targets', () => {
  expect(require('../image1.gif')).toBe('one');
  expect(require('../image2.gif')).toBe('two');
  expect(require('../image3.gif')).toBe('stub');
});
