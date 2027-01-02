/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {type URL, fileURLToPath} from 'node:url';
import {isError} from 'jest-util';
import {format as prettyFormat} from 'pretty-format';

// A `URL` of another realm, such as a test environment, is not an `instanceof`.
export const isUrlObject = (value: unknown): value is URL =>
  typeof value === 'object' &&
  value !== null &&
  'href' in value &&
  typeof value.href === 'string' &&
  'protocol' in value &&
  typeof value.protocol === 'string';

// A scheme has at least two characters here, as `C:` is a drive on Windows.
const isUrlString = (value: string) =>
  /^(?:data:|file:|[a-z][\d+.a-z-]+:\/\/)/i.test(value);

/**
 * Turns a path, a `file:` URL or a `URL` object into a path. A path is returned
 * as it is.
 */
export function toPath(optionName: string, value: unknown): string {
  if (typeof value === 'string' && value !== '' && !isUrlString(value)) {
    return value;
  }
  if (typeof value !== 'string' && !isUrlObject(value)) {
    throw new TypeError(
      `Jest: \`${optionName}\` must be a path or a \`file:\` URL, but received: ${prettyFormat(value)}`,
    );
  }

  const url = typeof value === 'string' ? value : value.href;
  if (!/^file:/i.test(url)) {
    throw new TypeError(
      `Jest: \`${optionName}\` must be a path or a \`file:\` URL, but received: ${prettyFormat(url)}`,
    );
  }
  try {
    return fileURLToPath(url);
  } catch (error) {
    throw new TypeError(
      `Jest: \`${optionName}\` is not a valid \`file:\` URL: ${url}\n${isError(error) ? error.message : String(error)}`,
      {cause: error},
    );
  }
}
