/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import ErrorWithStack from '../ErrorWithStack';

describe('ErrorWithStack', () => {
  const message = '💩 something went wrong';
  const callsite = () => {};

  it('calls Error.captureStackTrace with given callsite when capture exists', () => {
    jest.spyOn(Error, 'captureStackTrace');

    const actual = new ErrorWithStack(message, callsite);

    expect(actual).toBeInstanceOf(Error);
    expect(actual.message).toBe(message);
    expect(Error.captureStackTrace).toHaveBeenCalledWith(actual, callsite);
  });

  it('starts the stack at the caller of the callsite', () => {
    let reference: Error;
    function callsiteOnTheStack() {
      reference = new Error(message);
      return new ErrorWithStack(message, callsiteOnTheStack);
    }

    const stackLines = callsiteOnTheStack().stack!.split('\n');
    const referenceLines = reference!.stack!.split('\n');

    expect(stackLines.length).toBeGreaterThan(1);
    expect(stackLines.slice(1)).toEqual(referenceLines.slice(2));
  });

  it('leaves Error.stackTraceLimit as it was', () => {
    const stackTraceLimit = Error.stackTraceLimit;

    // eslint-disable-next-line no-new
    new ErrorWithStack(message, callsite, 50);

    expect(Error.stackTraceLimit).toBe(stackTraceLimit);
  });

  it('captures at least as many frames as the given stack limit', () => {
    const stackTraceLimit = Error.stackTraceLimit;
    function callsiteOnTheStack() {
      return new ErrorWithStack(message, callsiteOnTheStack, 30);
    }
    function recurse(depth: number): ErrorWithStack {
      return depth === 0 ? callsiteOnTheStack() : recurse(depth - 1);
    }

    Error.stackTraceLimit = 5;
    let error;
    try {
      error = recurse(40);
    } finally {
      Error.stackTraceLimit = stackTraceLimit;
    }

    expect(error.stack!.split('\n')).toHaveLength(31);
  });
});
