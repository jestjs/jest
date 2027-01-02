/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {isError} from '@jest/expect-utils';
import type {MatcherHintOptions} from 'jest-matcher-utils';
import {
  formatExecError,
  formatStackTrace,
  separateMessageFromStack,
} from 'jest-message-util';
import {
  printExpectedConstructorName,
  printExpectedConstructorNameNot,
  printReceivedConstructorName,
  printReceivedConstructorNameNot,
  printReceivedStringContainExpectedResult,
  printReceivedStringContainExpectedSubstring,
} from './print';
import type {
  ExpectationResult,
  JestMatcherUtils,
  MatcherFunction,
  MatchersObject,
  SyncExpectationResult,
} from './types';

const DID_NOT_THROW = 'Received function did not throw';

type Thrown =
  | {
      hasMessage: true;
      isError: true;
      message: string;
      value: Error;
    }
  | {
      hasMessage: true;
      isError: false;
      message: string;
      value: any;
    }
  | {
      hasMessage: false;
      isError: false;
      message: undefined;
      value: any;
    };

const getThrown = (e: any): Thrown => {
  const message = e?.message;

  if (typeof message !== 'string') {
    return {
      hasMessage: false,
      isError: false,
      message: undefined,
      value: e,
    };
  }

  return {
    hasMessage: true,
    isError: typeof e.name === 'string' && typeof e.stack === 'string',
    message,
    value: e,
  };
};

// Only string and RegExp matchers need a textual form of a non-error value.
const getThrownMessage = (thrown: Thrown | null): string | undefined => {
  if (thrown === null || thrown.hasMessage) {
    return thrown?.message;
  }
  try {
    return String(thrown.value);
  } catch {
    // A value such as Object.create(null) has no string representation.
    return undefined;
  }
};

export const createMatcher = (
  matcherName: string,
  fromPromise?: boolean,
): MatcherFunction<[any]> =>
  function (received, expected): ExpectationResult {
    const options = {
      isNot: this.isNot,
      promise: this.promise,
    };

    let thrown = null;

    if (typeof received === 'function') {
      try {
        received();
      } catch (error) {
        thrown = getThrown(error);
      }
    } else if (fromPromise) {
      // Treating a Promise.resolve(err) as "throws" is unusual but matches with
      // previous versions of Jest.
      thrown =
        this.promise === 'rejects' || isError(received)
          ? getThrown(received)
          : null;
    } else {
      const placeholder = expected === undefined ? '' : 'expected';
      throw new Error(
        this.utils.matcherErrorMessage(
          this.utils.matcherHint(matcherName, undefined, placeholder, options),
          `${this.utils.RECEIVED_COLOR('received')} value must be a function`,
          this.utils.printWithType(
            'Received',
            received,
            this.utils.printReceived,
          ),
        ),
      );
    }

    if (expected === undefined) {
      return toThrow(this.utils, matcherName, options, thrown);
    }
    if (typeof expected === 'function') {
      return toThrowExpectedClass(
        this.utils,
        matcherName,
        options,
        thrown,
        expected,
      );
    }
    if (typeof expected === 'string') {
      return toThrowExpectedString(
        this.utils,
        matcherName,
        options,
        thrown,
        expected,
      );
    }
    if (expected !== null && typeof expected.test === 'function') {
      return toThrowExpectedRegExp(
        this.utils,
        matcherName,
        options,
        thrown,
        expected,
      );
    }
    if (expected !== null && typeof expected.asymmetricMatch === 'function') {
      return toThrowExpectedAsymmetric(
        this.utils,
        matcherName,
        options,
        thrown,
        expected,
      );
    }
    if (expected !== null && typeof expected === 'object') {
      return toThrowExpectedObject(
        this.utils,
        matcherName,
        options,
        thrown,
        expected,
      );
    }
    throw new Error(
      this.utils.matcherErrorMessage(
        this.utils.matcherHint(matcherName, undefined, undefined, options),
        `${this.utils.EXPECTED_COLOR(
          'expected',
        )} value must be a string or regular expression or class or error`,
        this.utils.printWithType(
          'Expected',
          expected,
          this.utils.printExpected,
        ),
      ),
    );
  };

const matchers: MatchersObject = {
  toThrow: createMatcher('toThrow'),
};

const toThrowExpectedRegExp = (
  utils: JestMatcherUtils,
  matcherName: string,
  options: MatcherHintOptions,
  thrown: Thrown | null,
  expected: RegExp,
): SyncExpectationResult => {
  const received = getThrownMessage(thrown);
  const pass = received !== undefined && expected.test(received);

  const message = pass
    ? () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(utils, 'Expected pattern: not ', expected) +
        (thrown !== null && thrown.hasMessage
          ? formatReceived(
              utils,
              'Received message:     ',
              thrown,
              'message',
              expected,
            ) + formatStack(thrown)
          : formatReceived(utils, 'Received value:       ', thrown, 'value'))
    : () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(utils, 'Expected pattern: ', expected) +
        (thrown === null
          ? `\n${DID_NOT_THROW}`
          : thrown.hasMessage
            ? formatReceived(utils, 'Received message: ', thrown, 'message') +
              formatStack(thrown)
            : formatReceived(utils, 'Received value:   ', thrown, 'value'));

  return {message, pass};
};

type AsymmetricMatcher = {
  asymmetricMatch: (received: unknown) => boolean;
};

const toThrowExpectedAsymmetric = (
  utils: JestMatcherUtils,
  matcherName: string,
  options: MatcherHintOptions,
  thrown: Thrown | null,
  expected: AsymmetricMatcher,
): SyncExpectationResult => {
  const pass = thrown !== null && expected.asymmetricMatch(thrown.value);

  const message = pass
    ? () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(utils, 'Expected asymmetric matcher: not ', expected) +
        '\n' +
        (thrown !== null && thrown.hasMessage
          ? formatReceived(utils, 'Received name:    ', thrown, 'name') +
            formatReceived(utils, 'Received message: ', thrown, 'message') +
            formatStack(thrown)
          : formatReceived(utils, 'Thrown value: ', thrown, 'value'))
    : () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(utils, 'Expected asymmetric matcher: ', expected) +
        '\n' +
        (thrown === null
          ? DID_NOT_THROW
          : thrown.hasMessage
            ? formatReceived(utils, 'Received name:    ', thrown, 'name') +
              formatReceived(utils, 'Received message: ', thrown, 'message') +
              formatStack(thrown)
            : formatReceived(utils, 'Thrown value: ', thrown, 'value'));

  return {message, pass};
};

const toThrowExpectedObject = (
  utils: JestMatcherUtils,
  matcherName: string,
  options: MatcherHintOptions,
  thrown: Thrown | null,
  expected: Error,
): SyncExpectationResult => {
  const values = new Map<string, number>();
  const expectedMessageAndCause = createMessageAndCause(expected, values);
  const thrownMessageAndCause = thrown?.hasMessage
    ? createMessageAndCause(thrown.value, values)
    : null;
  const isCompareErrorInstance = thrown?.isError && isError(expected);
  const isExpectedCustomErrorInstance =
    expected.constructor.name !== Error.name;

  const pass =
    thrown !== null &&
    thrown.message === expected.message &&
    thrownMessageAndCause?.id === expectedMessageAndCause.id &&
    (!isCompareErrorInstance ||
      !isExpectedCustomErrorInstance ||
      thrown.value instanceof expected.constructor);

  const message = pass
    ? () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(
          utils,
          `Expected ${messageAndCause(expected)}: not `,
          expectedMessageAndCause.print(),
        ) +
        (thrown !== null && thrown.hasMessage
          ? formatStack(thrown)
          : formatReceived(utils, 'Received value:       ', thrown, 'value'))
    : () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        (thrown === null
          ? // eslint-disable-next-line prefer-template
            formatExpected(
              utils,
              `Expected ${messageAndCause(expected)}: `,
              expectedMessageAndCause.print(),
            ) +
            '\n' +
            DID_NOT_THROW
          : thrown.hasMessage
            ? // eslint-disable-next-line prefer-template
              utils.printDiffOrStringify(
                expectedMessageAndCause.print(),
                thrownMessageAndCause?.print(),
                `Expected ${messageAndCause(expected)}`,
                `Received ${messageAndCause(thrown.value)}`,
                true,
              ) +
              '\n' +
              formatStack(thrown)
            : formatExpected(
                utils,
                `Expected ${messageAndCause(expected)}: `,
                expectedMessageAndCause.print(),
              ) + formatReceived(utils, 'Received value:   ', thrown, 'value'));

  return {message, pass};
};

const toThrowExpectedClass = (
  utils: JestMatcherUtils,
  matcherName: string,
  options: MatcherHintOptions,
  thrown: Thrown | null,
  expected: Function,
): SyncExpectationResult => {
  let pass = false;
  if (thrown !== null) {
    try {
      pass = thrown.value instanceof expected;
    } catch (error) {
      // An arrow function or a method has no prototype to check against.
      if (
        typeof expected.prototype === 'object' &&
        expected.prototype !== null
      ) {
        throw error;
      }
      throw new Error(
        utils.matcherErrorMessage(
          utils.matcherHint(matcherName, undefined, undefined, options),
          `${utils.EXPECTED_COLOR('expected')} value must be a class or a constructor function`,
          utils.printWithType('Expected', expected, utils.printExpected),
        ),
        {cause: error},
      );
    }
  }

  const message = pass
    ? () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        printExpectedConstructorNameNot(
          utils,
          'Expected constructor',
          expected,
        ) +
        (thrown !== null &&
        thrown.value != null &&
        typeof thrown.value.constructor === 'function' &&
        thrown.value.constructor !== expected
          ? printReceivedConstructorNameNot(
              utils,
              'Received constructor',
              thrown.value.constructor,
              expected,
            )
          : '') +
        '\n' +
        (thrown !== null && thrown.hasMessage
          ? formatReceived(utils, 'Received message: ', thrown, 'message') +
            formatStack(thrown)
          : formatReceived(utils, 'Received value: ', thrown, 'value'))
    : () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        printExpectedConstructorName(utils, 'Expected constructor', expected) +
        (thrown === null
          ? `\n${DID_NOT_THROW}`
          : `${
              thrown.value != null &&
              typeof thrown.value.constructor === 'function'
                ? printReceivedConstructorName(
                    utils,
                    'Received constructor',
                    thrown.value.constructor,
                  )
                : ''
            }\n${
              thrown.hasMessage
                ? formatReceived(
                    utils,
                    'Received message: ',
                    thrown,
                    'message',
                  ) + formatStack(thrown)
                : formatReceived(utils, 'Received value: ', thrown, 'value')
            }`);

  return {message, pass};
};

const toThrowExpectedString = (
  utils: JestMatcherUtils,
  matcherName: string,
  options: MatcherHintOptions,
  thrown: Thrown | null,
  expected: string,
): SyncExpectationResult => {
  const received = getThrownMessage(thrown);
  const pass = received !== undefined && received.includes(expected);

  const message = pass
    ? () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(utils, 'Expected substring: not ', expected) +
        (thrown !== null && thrown.hasMessage
          ? formatReceived(
              utils,
              'Received message:       ',
              thrown,
              'message',
              expected,
            ) + formatStack(thrown)
          : formatReceived(utils, 'Received value:         ', thrown, 'value'))
    : () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, undefined, options) +
        '\n\n' +
        formatExpected(utils, 'Expected substring: ', expected) +
        (thrown === null
          ? `\n${DID_NOT_THROW}`
          : thrown.hasMessage
            ? formatReceived(utils, 'Received message:   ', thrown, 'message') +
              formatStack(thrown)
            : formatReceived(utils, 'Received value:     ', thrown, 'value'));

  return {message, pass};
};

const toThrow = (
  utils: JestMatcherUtils,
  matcherName: string,
  options: MatcherHintOptions,
  thrown: Thrown | null,
): SyncExpectationResult => {
  const pass = thrown !== null;

  const message = pass
    ? () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, '', options) +
        '\n\n' +
        (thrown !== null && thrown.hasMessage
          ? formatReceived(utils, 'Error name:    ', thrown, 'name') +
            formatReceived(utils, 'Error message: ', thrown, 'message') +
            formatStack(thrown)
          : formatReceived(utils, 'Thrown value: ', thrown, 'value'))
    : () =>
        // eslint-disable-next-line prefer-template
        utils.matcherHint(matcherName, undefined, '', options) +
        '\n\n' +
        DID_NOT_THROW;

  return {message, pass};
};

const formatExpected = (
  utils: JestMatcherUtils,
  label: string,
  expected: unknown,
) => `${label + utils.printExpected(expected)}\n`;

const formatReceived = (
  utils: JestMatcherUtils,
  label: string,
  thrown: Thrown | null,
  key: string,
  expected?: string | RegExp,
) => {
  if (thrown === null) {
    return '';
  }

  if (key === 'message' && thrown.hasMessage) {
    const message = thrown.message;

    if (typeof expected === 'string') {
      const index = message.indexOf(expected);
      if (index !== -1) {
        return `${
          label +
          printReceivedStringContainExpectedSubstring(
            utils,
            message,
            index,
            expected.length,
          )
        }\n`;
      }
    } else if (expected instanceof RegExp) {
      return `${
        label +
        printReceivedStringContainExpectedResult(
          utils,
          message,
          typeof expected.exec === 'function' ? expected.exec(message) : null,
        )
      }\n`;
    }

    return `${label + utils.printReceived(message)}\n`;
  }

  if (key === 'name') {
    return thrown.isError
      ? `${label + utils.printReceived(thrown.value.name)}\n`
      : '';
  }

  if (key === 'value') {
    return thrown.isError
      ? ''
      : `${label + utils.printReceived(thrown.value)}\n`;
  }

  return '';
};

const formatStack = (thrown: Thrown | null) => {
  if (thrown === null || !thrown.isError) {
    return '';
  }

  const config = {
    rootDir: process.cwd(),
    testMatch: [],
  };
  const options = {
    noStackTrace: false,
  };
  if (thrown.value instanceof AggregateError) {
    return formatExecError(thrown.value, config, options);
  }
  return formatStackTrace(
    separateMessageFromStack(thrown.value.stack!).stack,
    config,
    options,
  );
};

type SerializedCauses = Map<object, {copy: object; index: number}>;

function circularCause(index: number) {
  return ['[Circular cause]', index];
}

function createMessageAndCause(error: Error, values: Map<string, number>) {
  if (!error.cause) {
    return {id: error.message, print: () => error.message};
  }

  const causes: SerializedCauses = new Map();
  const seen = new Map<object, unknown>();

  // Compare by value even when only one side shares an object. A node's key
  // contains its children's IDs, so it never expands an entire subtree.
  function visit(node: object): number {
    seen.set(node, undefined); // A reference to an ancestor is a cycle.

    let root = true;
    const key = JSON.stringify(node, (_, value) => {
      if (typeof value === 'bigint' || value === undefined) {
        return String(value);
      }
      if (root) {
        root = false;
        return value;
      }
      if (isObject(value)) {
        const cause = causes.get(value);
        const child = cause?.copy ?? value;
        if (!seen.has(child)) visit(child);
        const ref = seen.get(child);
        // Keep fields that point back to an active cause. Returning undefined
        // here would make them indistinguishable from missing fields.
        return cause && ref === undefined ? circularCause(cause.index) : ref;
      }
      return value;
    });
    const id = values.get(key) ?? values.size;
    values.set(key, id);
    // Inline boxed primitives so they compare like their literal values.
    // Arrays get their own ID, so a tuple cannot be a literal field.
    const primitive = key && key[0] !== '{' && key[0] !== '[';
    seen.set(node, primitive ? JSON.parse(key) : [id]);
    return id;
  }

  const id = visit(buildSerializeError(error, causes));
  return {
    id,
    print() {
      // Reuse the recorded fields so printing a diff never rereads a getter.
      const nodes = Array.from(values, ([key]) => key);
      const printed = new Map<number, string>();
      function expand(index: number, field: string): unknown {
        const previous = printed.get(index);
        if (previous !== undefined) return `[Same as ${previous}]`;
        printed.set(index, field);
        const node: Record<string, unknown> = JSON.parse(nodes[index]);
        if (!isObject(node)) return node;
        for (const key of Object.keys(node)) {
          const ref = node[key];
          // Only single-element tuples are IDs. Leave circular causes intact.
          if (Array.isArray(ref) && ref.length === 1) {
            node[key] = expand(ref[0], key);
          }
        }
        return node;
      }
      return JSON.stringify(expand(id, 'error'));
    },
  };
}

function buildSerializeError(
  error: {[key: string]: any},
  causes: SerializedCauses,
) {
  if (!isObject(error)) {
    return error;
  }

  const previous = causes.get(error);
  if (previous !== undefined) {
    // Even array causes are copied into plain objects below, so a tuple
    // distinguishes a back reference from a literal cause.
    return circularCause(previous.index);
  }

  const result: {[key: string]: any} = {};
  causes.set(error, {copy: result, index: causes.size});
  for (const name of Object.getOwnPropertyNames(error).sort()) {
    if (['stack', 'fileName', 'lineNumber'].includes(name)) {
      continue;
    }
    if (name === 'cause') {
      result[name] = buildSerializeError(error['cause'], causes);
      continue;
    }
    result[name] = error[name];
  }

  return result;
}

function isObject(obj: unknown) {
  return obj != null && typeof obj === 'object';
}

function messageAndCause(error: Error) {
  return error.cause === undefined ? 'message' : 'message and cause';
}

export default matchers;
