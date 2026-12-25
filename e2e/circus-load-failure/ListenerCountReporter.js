/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

class ListenerCountReporter {
  onRunComplete() {
    for (const eventName of [
      'uncaughtException',
      'unhandledRejection',
      'rejectionHandled',
    ]) {
      console.log(`${eventName}: ${process.listenerCount(eventName)}`);
    }
  }
}

module.exports = ListenerCountReporter;
