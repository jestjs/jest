/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {alignedAnsiStyleSerializer} from '@jest/test-utils';
import jestExpect from '../';

expect.addSnapshotSerializer(alignedAnsiStyleSerializer);

// Custom Error class because node versions have different stack trace strings.
class CustomError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'Error';
    this.stack =
      'Error\n' +
      '  at jestExpect' +
      ' (packages/expect/src/__tests__/toThrowMatchers-test.js:24:74)';
  }
}

describe('toThrow', () => {
  class Err extends CustomError {}
  class Err2 extends CustomError {}

  test('to throw or not to throw', () => {
    jestExpect(() => {
      throw new CustomError('apple');
    }).toThrow();
    jestExpect(() => {}).not.toThrow();
  });

  test('matches thrown values that cannot be converted to a string', () => {
    const reason = Object.assign(Object.create(null), {code: 'OFFLINE'});
    const fail = () => {
      throw reason;
    };

    jestExpect(fail).toThrow();
    jestExpect(fail).toThrow(expect.objectContaining({code: 'OFFLINE'}));
    jestExpect(fail).not.toThrow('');
    jestExpect(fail).not.toThrow(/./);
  });

  test('matches a rejection even when its toString method throws', async () => {
    const reason = {
      code: 'OFFLINE',
      toString() {
        throw new Error('Cannot convert rejection to a string');
      },
    };

    await jestExpect(Promise.reject(reason)).rejects.toThrow(
      expect.objectContaining({code: 'OFFLINE'}),
    );
  });

  describe('substring', () => {
    it('passes', () => {
      jestExpect(() => {
        throw new CustomError('apple');
      }).toThrow('apple');
      jestExpect(() => {
        throw new CustomError('banana');
      }).not.toThrow('apple');
      jestExpect(() => {}).not.toThrow('apple');
    });

    test('did not throw at all', () => {
      expect(() =>
        jestExpect(() => {}).toThrow('apple'),
      ).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message did not match (error)', () => {
      expect(() => {
        jestExpect(() => {
          throw new CustomError('apple');
        }).toThrow('banana');
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message did not match (non-error falsey)', () => {
      expect(() => {
        jestExpect(() => {
          // eslint-disable-next-line no-throw-literal
          throw '';
        }).toThrow('Server Error');
      }).toThrowErrorMatchingSnapshot();
    });

    it('properly escapes strings when matching against errors', () => {
      jestExpect(() => {
        throw new TypeError('"this"? throws.');
      }).toThrow('"this"? throws.');
    });

    test('threw, but message should not match (error)', () => {
      expect(() => {
        jestExpect(() => {
          throw new CustomError('Invalid array length');
        }).not.toThrow('array');
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message should not match (non-error truthy)', () => {
      expect(() => {
        jestExpect(() => {
          // eslint-disable-next-line no-throw-literal
          throw 'Internal Server Error';
        }).not.toThrow('Server Error');
      }).toThrowErrorMatchingSnapshot();
    });
  });

  describe('regexp', () => {
    it('passes', () => {
      jestExpect(() => {
        throw new CustomError('apple');
      }).toThrow(/apple/);
      jestExpect(() => {
        throw new CustomError('banana');
      }).not.toThrow(/apple/);
      jestExpect(() => {}).not.toThrow(/apple/);
    });

    test('did not throw at all', () => {
      expect(() =>
        jestExpect(() => {}).toThrow(/apple/),
      ).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message did not match (error)', () => {
      expect(() => {
        jestExpect(() => {
          throw new CustomError('apple');
        }).toThrow(/banana/);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message did not match (non-error falsey)', () => {
      expect(() => {
        jestExpect(() => {
          // eslint-disable-next-line no-throw-literal
          throw 0;
        }).toThrow(/^[1-9]\d*/);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message should not match (error)', () => {
      expect(() => {
        jestExpect(() => {
          throw new CustomError('Invalid array length');
        }).not.toThrow(/ array /);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but message should not match (non-error truthy)', () => {
      expect(() => {
        jestExpect(() => {
          // eslint-disable-next-line no-throw-literal
          throw 404;
        }).not.toThrow(/^[1-9]\d*/);
      }).toThrowErrorMatchingSnapshot();
    });
  });

  describe('error class', () => {
    class SubErr extends Err {
      constructor(message?: string) {
        super(message);
        // In a carefully written error subclass,
        // name property is equal to constructor name.
        this.name = this.constructor.name;
      }
    }

    class SubSubErr extends SubErr {
      constructor(message?: string) {
        super(message);
        // In a carefully written error subclass,
        // name property is equal to constructor name.
        this.name = this.constructor.name;
      }
    }

    it('passes', () => {
      jestExpect(() => {
        throw new Err();
      }).toThrow(Err);
      jestExpect(() => {
        throw new Err();
      }).toThrow(CustomError);
      jestExpect(() => {
        throw new SubErr();
      }).toThrow(new SubErr());
      jestExpect(() => {
        throw new Err();
      }).not.toThrow(Err2);
      jestExpect(() => {}).not.toThrow(Err);
      jestExpect(() => {
        throw new SubErr();
      }).not.toThrow(new SubSubErr());
    });

    test('did not throw at all', () => {
      expect(() =>
        expect(() => {}).toThrow(Err),
      ).toThrowErrorMatchingSnapshot();
    });

    test('threw, but class did not match (error)', () => {
      expect(() => {
        jestExpect(() => {
          throw new Err('apple');
        }).toThrow(Err2);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but class did not match (non-error falsey)', () => {
      expect(() => {
        jestExpect(() => {
          // eslint-disable-next-line no-throw-literal
          throw undefined;
        }).toThrow(Err2);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but class should not match (error)', () => {
      expect(() => {
        jestExpect(() => {
          throw new Err('apple');
        }).not.toThrow(Err);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but class should not match (error subclass)', () => {
      expect(() => {
        jestExpect(() => {
          throw new SubErr('apple');
        }).not.toThrow(Err);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but class should not match (error subsubclass)', () => {
      expect(() => {
        jestExpect(() => {
          throw new SubSubErr('apple');
        }).not.toThrow(Err);
      }).toThrowErrorMatchingSnapshot();
    });

    test('threw, but class is a function without a prototype', () => {
      const arrow = () => {};
      expect(() => {
        jestExpect(() => {
          throw new Err('apple');
        }).toThrow(arrow);
      }).toThrowErrorMatchingSnapshot();
    });
  });

  describe('error-message', () => {
    // Received message in report if object has message property.
    class ErrorMessage {
      // not extending Error!
      constructor(public message: string) {}
    }
    const expected = new ErrorMessage('apple');

    test.each([null, undefined])(
      'reports %p as a thrown value when expecting an error',
      async value => {
        const throwValue = () => {
          throw value;
        };
        const error = new Error(String(value));

        jestExpect(throwValue).not.toThrow(error);
        expect(() => jestExpect(throwValue).toThrow(error)).toThrow(
          new RegExp(`Received value: .*${String(value)}`),
        );
        await jestExpect(Promise.reject(value)).rejects.not.toThrow(error);
      },
    );

    describe('pass', () => {
      test('isNot false', () => {
        jestExpect(() => {
          throw new ErrorMessage('apple');
        }).toThrow(expected);
      });

      test('isNot true', () => {
        jestExpect(() => {
          throw new ErrorMessage('banana');
        }).not.toThrow(expected);
      });
    });

    describe('fail', () => {
      test('isNot false', () => {
        expect(() =>
          jestExpect(() => {
            throw new ErrorMessage('banana');
          }).toThrow(expected),
        ).toThrowErrorMatchingSnapshot();
      });

      test('isNot true', () => {
        const message = 'Invalid array length';
        expect(() =>
          jestExpect(() => {
            throw new ErrorMessage(message);
          }).not.toThrow({message}),
        ).toThrowErrorMatchingSnapshot();
      });

      test('multiline diff highlight incorrect expected space', () => {
        // jest/issues/2673
        const a =
          "There is no route defined for key Settings. \nMust be one of: 'Home'";
        const b =
          "There is no route defined for key Settings.\nMust be one of: 'Home'";
        expect(() =>
          jestExpect(() => {
            throw new ErrorMessage(b);
          }).toThrow({message: a}),
        ).toThrowErrorMatchingSnapshot();
      });
    });
  });

  describe('error message and cause', () => {
    const errorA = new Error('A');
    const errorB = new Error('B', {cause: errorA});
    const expected = new Error('good', {cause: errorB});

    describe('pass', () => {
      test('isNot false', () => {
        jestExpect(() => {
          throw new Error('good', {cause: errorB});
        }).toThrow(expected);
      });

      test('isNot true, incorrect message', () => {
        jestExpect(() => {
          throw new Error('bad', {cause: errorB});
        }).not.toThrow(expected);
      });

      test('isNot true, incorrect cause', () => {
        jestExpect(() => {
          throw new Error('good', {cause: errorA});
        }).not.toThrow(expected);
      });

      test('matches shared cause fields by value', () => {
        const timeout = {code: 'TIMEOUT'};
        jestExpect(() => {
          throw new Error('request failed', {
            cause: {initial: timeout, retry: timeout},
          });
        }).toThrow(
          new Error('request failed', {
            cause: {initial: {code: 'TIMEOUT'}, retry: {code: 'TIMEOUT'}},
          }),
        );
      });

      test('compares a shared boxed value like its primitive', () => {
        class HttpStatus extends Number {}
        const status = new HttpStatus(503);
        const fail = () => {
          throw new Error('request failed', {
            cause: {initial: status, retry: status},
          });
        };

        jestExpect(fail).toThrow(
          new Error('request failed', {cause: {initial: 503, retry: 503}}),
        );
        jestExpect(fail).not.toThrow(
          new Error('request failed', {cause: {initial: 503}}),
        );
      });

      test('does not match a missing cause field that shares its value', () => {
        const timeout = {code: 'TIMEOUT'};
        jestExpect(() => {
          throw new Error('request failed', {
            cause: {initial: timeout, retry: timeout},
          });
        }).not.toThrow(
          new Error('request failed', {cause: {initial: timeout}}),
        );
      });

      test('reads a shared object once even when many paths lead to it', () => {
        const makeError = (leaf: object) => {
          let cause = leaf;
          for (let i = 0; i < 20; i++) {
            cause = {left: cause, right: cause};
          }
          return new Error('request failed', {cause});
        };
        let reads = 0;
        const error = makeError({
          get code() {
            if (++reads > 1) throw new Error('read the same leaf twice');
            return 'TIMEOUT';
          },
        });

        jestExpect(() => {
          throw error;
        }).toThrow(makeError({code: 'TIMEOUT'}));
        expect(reads).toBe(1);
      });

      test('visits each object once when all cause fields link back to each other', () => {
        let reads = 0;
        const makeError = () => {
          const nodes = Array.from({length: 10}, (_, index) => ({
            get value() {
              if (++reads > 20) throw new Error('read a node twice');
              return index;
            },
          }));
          for (const node of nodes) Object.assign(node, nodes);
          return new Error('request failed', {cause: nodes[0]});
        };

        jestExpect(() => {
          throw makeError();
        }).toThrow(makeError());
        expect(reads).toBe(20);
      });

      test('distinguishes shared fields that refer to different values', () => {
        const first = {code: 'TIMEOUT'};
        const second = {code: 'OFFLINE'};

        jestExpect(() => {
          throw new Error('request failed', {
            cause: {first, retry: first, second},
          });
        }).not.toThrow(
          new Error('request failed', {cause: {first, retry: second, second}}),
        );
      });

      test('handles a cycle inside a cause field', () => {
        const detail: Record<string, unknown> = {code: 'TIMEOUT'};
        detail.self = detail;
        const error = new Error('request failed', {cause: {detail}});
        jestExpect(() => {
          throw error;
        }).toThrow(error);
      });

      test('distinguishes a self-reference in the cause from a missing field', () => {
        const cause: Record<string, unknown> = {code: 'TIMEOUT'};
        cause.self = cause;
        const withSelf = new Error('request failed', {cause});
        const withoutSelf = new Error('request failed', {
          cause: {code: 'TIMEOUT'},
        });
        const fail = () => {
          throw withSelf;
        };

        jestExpect(fail).not.toThrow(withoutSelf);
        jestExpect(() => {
          throw withoutSelf;
        }).not.toThrow(withSelf);
        expect(() => jestExpect(fail).toThrow(withoutSelf)).toThrow(
          /Received message and cause: .*self/,
        );
      });

      test('compares the target of a cause field that closes a cycle', () => {
        const makeError = (self: boolean) => {
          const cause: Record<string, unknown> = {code: 'TIMEOUT'};
          const error = new Error('request failed', {cause});
          cause.link = self ? cause : error;
          return error;
        };
        const fail = () => {
          throw makeError(true);
        };

        jestExpect(fail).toThrow(makeError(true));
        jestExpect(fail).not.toThrow(makeError(false));
        jestExpect(fail).not.toThrow(
          new Error('request failed', {
            cause: {code: 'TIMEOUT', link: ['[Circular cause]', 1]},
          }),
        );
      });

      test('matches an error that is its own cause', () => {
        const error = new Error('outer');
        error.cause = error;
        const throwError = () => {
          throw error;
        };

        jestExpect(throwError).toThrow(error);
        jestExpect(throwError).not.toThrow(
          new Error('outer', {cause: '[Circular cause]'}),
        );
        jestExpect(throwError).not.toThrow(
          new Error('outer', {cause: ['[Circular cause]', 0]}),
        );
      });

      test('compares the messages in circular cause chains', () => {
        const makeError = (message: string) => {
          const inner = new Error(message);
          const outer = new Error('outer', {cause: inner});
          inner.cause = outer;
          return outer;
        };
        const throwError = () => {
          throw makeError('inner');
        };

        jestExpect(throwError).toThrow(makeError('inner'));
        jestExpect(throwError).not.toThrow(makeError('different'));
      });

      test('distinguishes which error a circular cause points to', () => {
        const inner = new Error('inner');
        const outer = new Error('outer', {cause: inner});
        inner.cause = outer;
        const other = new Error('inner');
        other.cause = other;

        jestExpect(() => {
          throw outer;
        }).not.toThrow(new Error('outer', {cause: other}));
      });

      test('isNot false, compare Error with object', () => {
        jestExpect(() => {
          throw errorB;
        }).toThrow({
          cause: {
            message: 'A',
          },
          message: 'B',
        });
      });

      test('isNot false, cause is string', () => {
        jestExpect(() => {
          throw new Error('Message', {cause: 'line 123'});
        }).toThrow({
          cause: 'line 123',
          message: 'Message',
        });
      });

      test('isNot false, cause is bigint', () => {
        jestExpect(() => {
          throw new Error('Message', {cause: 0n});
        }).toThrow({
          cause: 0n,
          message: 'Message',
        });
      });

      test('isNot false, cause is object', () => {
        jestExpect(() => {
          throw new Error('Message', {
            cause: {prop1: true, prop2: false, prop3: null, prop4: undefined},
          });
        }).toThrow({
          cause: {prop1: true, prop2: false, prop3: null, prop4: undefined},
          message: 'Message',
        });
      });
    });

    describe('fail', () => {
      test('isNot false, incorrect message', () => {
        expect(() =>
          jestExpect(() => {
            throw new Error('bad', {cause: errorB});
          }).toThrow(expected),
        ).toThrow(
          /^(?=.*Expected message and cause: ).*Received message and cause: /s,
        );
      });

      test('prints shared fields without reading them again', () => {
        let reads = 0;
        const timeout = {
          get code() {
            reads++;
            return 'TIMEOUT';
          },
        };
        const error = new Error('request failed', {
          cause: {initial: timeout, retry: timeout},
        });

        expect(() =>
          jestExpect(() => {
            throw error;
          }).toThrow(new Error('request failed')),
        ).toThrow(
          /Received message and cause: .*initial.*TIMEOUT.*retry.*\[Same as initial\]/,
        );
        expect(reads).toBe(1);
      });

      test('prints an error whose toJSON returns null', () => {
        const error = Object.assign(
          new Error('request failed', {cause: errorA}),
          {
            toJSON: () => null,
          },
        );

        expect(() =>
          jestExpect(() => {
            throw error;
          }).toThrow(new Error('request failed')),
        ).toThrow(/Received message and cause: .*null/);
      });

      test('prints the circular cause in the received error', () => {
        const error = new Error('outer');
        error.cause = error;

        expect(() =>
          jestExpect(() => {
            throw error;
          }).toThrow(new Error('outer')),
        ).toThrow(/Received message and cause: .*\[Circular cause\]/);
      });

      test('isNot true, incorrect cause', () => {
        expect(() =>
          jestExpect(() => {
            throw new Error('good', {cause: errorA});
          }).toThrow(expected),
        ).toThrow(
          /^(?=.*Expected message and cause: ).*Received message and cause: /s,
        );
      });
    });
  });

  describe('aggregate-errors', () => {
    const rejectAll = () =>
      Promise.any([
        Promise.reject(new Error('API 1 failed')),
        Promise.reject(new Error('API 2 failed')),
      ]);

    test('string', async () => {
      await jestExpect(rejectAll()).rejects.toThrow(
        'All promises were rejected',
      );
    });

    test('undefined', async () => {
      await jestExpect(rejectAll()).rejects.toThrow();
    });

    test('asymmetricMatch', async () => {
      await jestExpect(rejectAll()).rejects.toThrow(
        expect.objectContaining({
          message: 'All promises were rejected',
        }),
      );
    });

    test('regexp', async () => {
      await jestExpect(rejectAll()).rejects.toThrow(
        /All promises were rejected/,
      );
    });

    test('class', async () => {
      await jestExpect(rejectAll()).rejects.toThrow(AggregateError);
    });
  });

  describe('asymmetric', () => {
    describe('any-Class', () => {
      describe('pass', () => {
        test('isNot false', () => {
          jestExpect(() => {
            throw new Err('apple');
          }).toThrow(expect.any(Err));
        });

        test('isNot true', () => {
          jestExpect(() => {
            throw new Err('apple');
          }).not.toThrow(expect.any(Err2));
        });
      });

      describe('fail', () => {
        test('isNot false', () => {
          expect(() =>
            jestExpect(() => {
              throw new Err('apple');
            }).toThrow(expect.any(Err2)),
          ).toThrowErrorMatchingSnapshot();
        });

        test('isNot true', () => {
          expect(() =>
            jestExpect(() => {
              throw new Err('apple');
            }).not.toThrow(expect.any(Err)),
          ).toThrowErrorMatchingSnapshot();
        });
      });
    });

    describe('anything', () => {
      describe('pass', () => {
        test('isNot false', () => {
          jestExpect(() => {
            throw new CustomError('apple');
          }).toThrow(expect.anything());
        });

        test('isNot true', () => {
          jestExpect(() => {}).not.toThrow(expect.anything());
          jestExpect(() => {
            // eslint-disable-next-line no-throw-literal
            throw null;
          }).not.toThrow(expect.anything());
        });
      });

      describe('fail', () => {
        test('isNot false', () => {
          expect(() =>
            jestExpect(() => {
              // eslint-disable-next-line no-throw-literal
              throw null;
            }).toThrow(expect.anything()),
          ).toThrowErrorMatchingSnapshot();
        });

        test('isNot true', () => {
          expect(() =>
            jestExpect(() => {
              throw new CustomError('apple');
            }).not.toThrow(expect.anything()),
          ).toThrowErrorMatchingSnapshot();
        });
      });
    });

    describe('no-symbol', () => {
      // Test serialization of asymmetric matcher which has no property:
      // this.$$typeof = Symbol.for('jest.asymmetricMatcher')
      const matchError = {
        asymmetricMatch(received: Error | null | undefined) {
          return (
            received !== null &&
            received !== undefined &&
            received.name === 'Error'
          );
        },
      };
      const matchNotError = {
        asymmetricMatch(received: Error | null | undefined) {
          return (
            received !== null &&
            received !== undefined &&
            received.name !== 'Error'
          );
        },
      };

      describe('pass', () => {
        test('isNot false', () => {
          jestExpect(() => {
            throw new CustomError('apple');
          }).toThrow(matchError);
        });

        test('isNot true', () => {
          jestExpect(() => {
            throw new CustomError('apple');
          }).not.toThrow(matchNotError);
        });
      });

      describe('fail', () => {
        test('isNot false', () => {
          expect(() =>
            jestExpect(() => {
              throw new CustomError('apple');
            }).toThrow(matchNotError),
          ).toThrowErrorMatchingSnapshot();
        });

        test('isNot true', () => {
          expect(() =>
            jestExpect(() => {
              throw new CustomError('apple');
            }).not.toThrow(matchError),
          ).toThrowErrorMatchingSnapshot();
        });
      });
    });

    describe('objectContaining', () => {
      const matchError = expect.objectContaining({
        name: 'Error',
      });
      const matchNotError = expect.objectContaining({
        name: 'NotError',
      });

      describe('pass', () => {
        test('isNot false', () => {
          jestExpect(() => {
            throw new CustomError('apple');
          }).toThrow(matchError);
        });

        test('isNot true', () => {
          jestExpect(() => {
            throw new CustomError('apple');
          }).not.toThrow(matchNotError);
        });
      });

      describe('fail', () => {
        test('isNot false', () => {
          expect(() =>
            jestExpect(() => {
              throw new CustomError('apple');
            }).toThrow(matchNotError),
          ).toThrowErrorMatchingSnapshot();
        });

        test('isNot true', () => {
          expect(() =>
            jestExpect(() => {
              throw new CustomError('apple');
            }).not.toThrow(matchError),
          ).toThrowErrorMatchingSnapshot();
        });
      });
    });
  });

  describe('promise/async throws if rejects', () => {
    const asyncFn = async (shouldThrow?: boolean, resolve?: boolean) => {
      let err;
      if (shouldThrow) {
        err = new Err('async apple');
      }
      if (resolve) {
        return err || 'apple';
      }
      throw err || 'apple';
    };

    test('passes', async () => {
      expect.assertions(24);
      await jestExpect(Promise.reject(new Error())).rejects.toThrow();

      await jestExpect(asyncFn(true)).rejects.toThrow();
      await jestExpect(asyncFn(true)).rejects.toThrow(Err);
      await jestExpect(asyncFn(true)).rejects.toThrow(Error);
      await jestExpect(asyncFn(true)).rejects.toThrow('apple');
      await jestExpect(asyncFn(true)).rejects.toThrow(/app/);

      await jestExpect(asyncFn(true)).rejects.not.toThrow(Err2);
      await jestExpect(asyncFn(true)).rejects.not.toThrow('banana');
      await jestExpect(asyncFn(true)).rejects.not.toThrow(/banana/);

      await jestExpect(asyncFn(true, true)).resolves.toThrow();

      await jestExpect(asyncFn(false, true)).resolves.not.toThrow();
      await jestExpect(asyncFn(false, true)).resolves.not.toThrow(Error);
      await jestExpect(asyncFn(false, true)).resolves.not.toThrow('apple');
      await jestExpect(asyncFn(false, true)).resolves.not.toThrow(/apple/);
      await jestExpect(asyncFn(false, true)).resolves.not.toThrow('banana');
      await jestExpect(asyncFn(false, true)).resolves.not.toThrow(/banana/);

      await jestExpect(asyncFn()).rejects.toThrow();
      await jestExpect(asyncFn()).rejects.not.toThrow(Error);
      await jestExpect(asyncFn()).rejects.toThrow('apple');
      await jestExpect(asyncFn()).rejects.toThrow(/apple/);
      await jestExpect(asyncFn()).rejects.not.toThrow('banana');
      await jestExpect(asyncFn()).rejects.not.toThrow(/banana/);

      // Works with nested functions inside promises
      await jestExpect(
        Promise.reject(() => {
          throw new Error();
        }),
      ).rejects.toThrow();
      await jestExpect(Promise.reject(() => {})).rejects.not.toThrow();
    });

    test('did not throw at all', async () => {
      await expect(
        jestExpect(asyncFn(false, true)).rejects.toThrow(),
      ).rejects.toThrowErrorMatchingSnapshot();
    });

    test('threw, but class did not match', async () => {
      await expect(
        jestExpect(asyncFn(true)).rejects.toThrow(Err2),
      ).rejects.toThrowErrorMatchingSnapshot();
    });

    test('threw, but should not have', async () => {
      await expect(
        jestExpect(asyncFn(true)).rejects.not.toThrow(),
      ).rejects.toThrowErrorMatchingSnapshot();
    });

    test('rejects with non-Error value, expected substring does not match', async () => {
      await expect(
        jestExpect(Promise.reject('apple')).rejects.toThrow('banana'),
      ).rejects.toThrowErrorMatchingSnapshot();
    });
  });

  describe('expected is undefined', () => {
    test('threw, but should not have (non-error falsey)', () => {
      expect(() => {
        jestExpect(() => {
          // eslint-disable-next-line no-throw-literal
          throw null;
        }).not.toThrow();
      }).toThrowErrorMatchingSnapshot();
    });
  });

  test('invalid arguments', () => {
    expect(() =>
      jestExpect(() => {}).not.toThrow(111),
    ).toThrowErrorMatchingSnapshot();
  });

  test('invalid actual', () => {
    expect(() =>
      jestExpect('a string').toThrow(),
    ).toThrowErrorMatchingSnapshot();
  });
});
