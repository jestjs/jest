/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  type AssertionResult,
  type PackedValue,
  type SerializableError,
  type TestResult,
  packValue,
  unpackValue,
} from '@jest/test-result';

type NestedErrors = Pick<SerializableError, 'cause' | 'errors'>;

type WorkerError = SerializableError & {packedNestedErrors?: PackedValue};

export function packFailureDetails<T extends AssertionResult>(result: T): T {
  return result.failureDetails.length === 0
    ? result
    : {...result, failureDetails: packValue(result.failureDetails)};
}

export function unpackFailureDetails<T extends AssertionResult>(result: T): T {
  return result.failureDetails.length === 0
    ? result
    : {
        ...result,
        failureDetails: unpackValue(
          result.failureDetails as PackedValue,
        ) as Array<unknown>,
      };
}

export const packTestResult = (testResult: TestResult): TestResult => ({
  ...testResult,
  testResults: testResult.testResults.map(packFailureDetails),
});

export const unpackTestResult = (testResult: TestResult): TestResult => ({
  ...testResult,
  testResults: testResult.testResults.map(unpackFailureDetails),
});

export function packNestedErrors({
  cause,
  errors,
}: NestedErrors): Pick<WorkerError, 'packedNestedErrors'> {
  return cause === undefined && errors === undefined
    ? {}
    : {packedNestedErrors: packValue({cause, errors})};
}

export function unpackNestedErrors(error: WorkerError): SerializableError {
  if (error?.packedNestedErrors) {
    const nestedErrors = unpackValue(error.packedNestedErrors) as NestedErrors;
    delete error.packedNestedErrors;
    Object.assign(error, nestedErrors);
  }
  return error;
}
