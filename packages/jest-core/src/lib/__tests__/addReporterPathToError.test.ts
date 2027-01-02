/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {stripVTControlCharacters} from 'node:util';
import addReporterPathToError from '../addReporterPathToError';

const description =
  'An error occurred while adding the reporter at path "/reporter.js".';

const errorWithReadStack = new Error('failed');
void errorWithReadStack.stack;

test.each([
  ['an error', new TypeError('failed')],
  ['an error with a stack that was read', errorWithReadStack],
])('adds the path to %s once', (_, error) => {
  expect(addReporterPathToError(error, '/reporter.js')).toBe(error);
  expect(addReporterPathToError(error, '/reporter.js')).toBe(error);

  expect(stripVTControlCharacters(error.message)).toBe(
    `${description}\nfailed`,
  );
  const stack = stripVTControlCharacters(error.stack!);
  expect(stack.split(description)).toHaveLength(2);
  expect(stack).toContain('failed\n    at ');
});

test.each([
  ['a frozen error', Object.freeze(new Error('failed')), 'failed'],
  [
    'a `DOMException`',
    new DOMException('timed out', 'TimeoutError'),
    'timed out',
  ],
])('makes a new error for %s', (_, error, message) => {
  const {stack} = error;

  const result = addReporterPathToError(error, '/reporter.js');

  expect(stripVTControlCharacters(result.message)).toBe(
    `${description}\n${message}`,
  );
  expect(stripVTControlCharacters(result.stack!)).toBe(
    `Error: ${description}\n${stack}`,
  );
  expect(result.cause).toBe(error);
});

test.each([
  [{message: 42}, '42'],
  [{message: undefined}, 'undefined'],
  [{message: Symbol('failed')}, 'Symbol(failed)'],
  [{message: 'failed', stack: 42}, 'failed'],
])('adds the path to an error with %p', (properties, details) => {
  const error = Object.assign(new Error('original'), properties);

  expect(addReporterPathToError(error, '/reporter.js')).toBe(error);

  expect(stripVTControlCharacters(error.message)).toBe(
    `${description}\n${details}`,
  );
});

test.each([
  ['failed', 'failed'],
  [42, '42'],
  [undefined, 'undefined'],
  [null, 'null'],
  [Symbol('failed'), 'Symbol(failed)'],
  [{code: 42}, '{ code: 42 }'],
])('describes a thrown %p', (value, details) => {
  const result = addReporterPathToError(value, '/reporter.js');

  expect(stripVTControlCharacters(result.message)).toBe(
    `${description}\n${details}`,
  );
  expect(result.stack).toContain(result.message);
  expect(result.cause).toBe(value);
});
