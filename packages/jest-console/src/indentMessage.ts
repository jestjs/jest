/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {LogMessage} from './types';

export default function indentMessage(
  message: LogMessage,
  groupDepth: number,
): string {
  if (groupDepth === 0) {
    return message;
  }

  const indentation = '  '.repeat(groupDepth);

  return indentation + message.replaceAll('\n', `\n${indentation}`);
}
