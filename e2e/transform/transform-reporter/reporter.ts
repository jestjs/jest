/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {Detail} from './detail';

enum Message {
  RunComplete = 'Custom reporter ran',
}

export default class CustomReporter {
  onRunComplete(): void {
    process.stdout.write(`${Message.RunComplete} ${Detail.Transformed}\n`);
  }
}
