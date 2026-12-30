/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

type Shape = {height: number; width: number};

export function describeShape({height, width}: Shape): string {
  if (height === width) {
    return 'square';
  }
  return height > width ? 'tall' : 'wide';
}

export const area = ({height, width}: Shape): number => height * width;
