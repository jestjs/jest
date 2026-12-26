/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class UnhandledPromiseRejection extends Error {
  constructor(reason: unknown) {
    super('Unhandled promise rejection', {cause: reason});
    // The rejection's stack belongs to its cause, not to the reporter.
    this.stack = this.message;
  }
}
