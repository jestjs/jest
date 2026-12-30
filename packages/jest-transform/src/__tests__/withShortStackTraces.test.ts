/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import withShortStackTraces from '../withShortStackTraces';

const originalStackTraceLimit = Error.stackTraceLimit;

beforeEach(() => {
  Error.stackTraceLimit = 100;
});

afterEach(() => {
  Error.stackTraceLimit = originalStackTraceLimit;
});

function atDepth<Result>(depth: number, callback: () => Result): Result {
  return depth === 0 ? callback() : atDepth(depth - 1, callback);
}

function importingFile(transform: () => unknown): unknown {
  try {
    withShortStackTraces(transform);
  } catch (error) {
    return error;
  }
  throw new Error('expected the transform to throw');
}

const countImportingFrames = (error: unknown) =>
  (error as Error)
    .stack!.split('\n')
    .filter(line => line.includes('at importingFile ')).length;

test('adds the frames of the caller to an error from deep in the transform', () => {
  const error = importingFile(() =>
    atDepth(20, () => {
      throw new Error('cannot transform');
    }),
  );

  expect(countImportingFrames(error)).toBe(1);
  expect((error as Error).stack).toMatch(/^Error: cannot transform\n/);
});

test('does not repeat frames that the error already has', () => {
  const error = importingFile(() => {
    throw new Error('cannot transform');
  });
  const lines = (error as Error).stack!.split('\n');

  expect(countImportingFrames(error)).toBe(1);
  expect(new Set(lines).size).toBe(lines.length);
});

test('adds the frames of every caller once when transforms are nested', () => {
  const error = importingFile(() =>
    atDepth(20, () =>
      withShortStackTraces(() =>
        atDepth(20, () => {
          throw new Error('cannot transform');
        }),
      ),
    ),
  );

  expect(countImportingFrames(error)).toBe(1);
});

test('adds the frames of the caller when all captured frames are hidden', () => {
  const error = importingFile(() => {
    const hiddenError = new Error('Unknown option:\n.foo');
    hiddenError.stack = String(hiddenError);
    throw hiddenError;
  });

  expect(countImportingFrames(error)).toBe(1);
  expect((error as Error).stack).toMatch(
    /^Error: Unknown option:\n\.foo\n\s+at /,
  );
});

test('keeps a stack that the transformer wrote without frames', () => {
  const error = new Error('cannot transform');
  error.stack = 'cannot transform\n\n> 1 | const = 1;';

  expect(
    importingFile(() => {
      throw error;
    }),
  ).toBe(error);
  expect(error.stack).toBe('cannot transform\n\n> 1 | const = 1;');
});

test.each<[string, unknown]>([
  ['a string', 'cannot transform'],
  ['undefined', undefined],
  ['a frozen error', Object.freeze(new Error('cannot transform'))],
  [
    'an error without a stack',
    Object.defineProperty(new Error('cannot transform'), 'stack', {
      value: undefined,
    }),
  ],
  [
    'an error with a throwing `stack` getter',
    Object.defineProperty(new Error('cannot transform'), 'stack', {
      get() {
        throw new Error('no stack');
      },
    }),
  ],
])('rethrows %s', (_, thrown) => {
  expect(
    Object.is(
      importingFile(() => {
        throw thrown;
      }),
      thrown,
    ),
  ).toBe(true);
});
