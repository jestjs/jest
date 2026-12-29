/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import stringToBytes from '../stringToBytes';

describe('numeric input', () => {
  test('0 should be 0', () => {
    expect(stringToBytes(0)).toBe(0);
  });

  test('> 1 represents bytes', () => {
    expect(stringToBytes(50)).toBe(50);
  });

  test('2 is the smallest number of bytes', () => {
    expect(stringToBytes(2)).toBe(2);
  });

  test.each([
    [2.5, 2],
    [50.8, 50],
    ['1024.5', 1024],
    [68_719_476_736 / 3, 22_906_492_245],
    ['1.0005KB', 1000],
    ['0.0025KB', 2],
  ])('rounds %p down to whole bytes', (input, expected) => {
    expect(stringToBytes(input)).toBe(expected);
  });

  test.each([1.1, 1.5, '1.5', 1.9, -5, Infinity])(
    'should throw for %p, which is neither a share nor at least 2 bytes',
    input => {
      expect(() => stringToBytes(input, 54)).toThrow(
        'Unexpected numerical input',
      );
    },
  );

  test.each(['0.0015KB', '0.001KB', '0.0001KB', '1%', '0.01', 0.01, 0.03])(
    'should throw for %p, which is less than 2 bytes',
    input => {
      expect(() => stringToBytes(input, 54)).toThrow(
        'Unexpected numerical input',
      );
    },
  );

  test.each([1, '1', '100%'])('%p is all of the memory', input => {
    expect(stringToBytes(input, 54)).toBe(54);
  });

  test.each(['0%', '0KB', '0.0GiB'])('%p is 0', input => {
    expect(stringToBytes(input, 54)).toBe(0);
  });

  test('< 1 represents a %', () => {
    expect(stringToBytes(0.3, 51)).toBe(15);
  });

  test('should throw when no reference supplied', () => {
    expect(() => stringToBytes(0.3)).toThrow(
      'For a percentage based memory limit a percentageReference must be supplied',
    );
  });

  test('should throw on a bad input', () => {
    expect(() => stringToBytes(-0.3, 51)).toThrow('Unexpected numerical input');
  });
});

describe('string input', () => {
  describe('numeric passthrough', () => {
    test('0 should be 0', () => {
      expect(stringToBytes('0')).toBe(0);
    });

    test('> 1 represents bytes', () => {
      expect(stringToBytes('50')).toBe(50);
    });

    test('< 1 represents a %', () => {
      expect(stringToBytes('0.3', 51)).toBe(15);
    });

    test('should throw when no reference supplied', () => {
      expect(() => stringToBytes('0.3')).toThrow(
        'For a percentage based memory limit a percentageReference must be supplied',
      );
    });

    test('should throw on a bad input', () => {
      expect(() => stringToBytes('-0.3', 51)).toThrow(
        'Unexpected numerical input',
      );
    });
  });

  describe('parsing', () => {
    test('0%', () => {
      expect(stringToBytes('0%', 51)).toBe(0);
    });

    test('30%', () => {
      expect(stringToBytes('30%', 51)).toBe(15);
    });

    test('80%', () => {
      expect(stringToBytes('80%', 51)).toBe(40);
    });

    test('100%', () => {
      expect(stringToBytes('100%', 51)).toBe(51);
    });

    // The units caps is intentionally janky to test for forgiving string parsing.
    describe('k', () => {
      test('30k', () => {
        expect(stringToBytes('30K')).toBe(30_000);
      });

      test('30KB', () => {
        expect(stringToBytes('30kB')).toBe(30_000);
      });

      test('30KiB', () => {
        expect(stringToBytes('30kIb')).toBe(30_720);
      });
    });

    describe('m', () => {
      test('30M', () => {
        expect(stringToBytes('30M')).toBe(30_000_000);
      });

      test('30MB', () => {
        expect(stringToBytes('30MB')).toBe(30_000_000);
      });

      test('30MiB', () => {
        expect(stringToBytes('30MiB')).toBe(31_457_280);
      });
    });

    describe('g', () => {
      test('30G', () => {
        expect(stringToBytes('30G')).toBe(30_000_000_000);
      });

      test('30GB', () => {
        expect(stringToBytes('30gB')).toBe(30_000_000_000);
      });

      test('30GiB', () => {
        expect(stringToBytes('30GIB')).toBe(32_212_254_720);
      });
    });

    test.each(['50MB2', '5x0MB', '-50MB', '150%', '', ' '])(
      'should throw for %p',
      input => {
        expect(() => stringToBytes(input, 51)).toThrow('Unexpected');
      },
    );

    test('unknown unit', () => {
      expect(() => stringToBytes('50XX')).toThrow('Unexpected input');
    });
  });
});

test('nesting', () => {
  expect(stringToBytes(stringToBytes(stringToBytes('30%', 51)))).toBe(15);
});

test('null', () => {
  expect(stringToBytes(null)).toBeNull();
});

test('undefined', () => {
  expect(stringToBytes(undefined)).toBeUndefined();
});
