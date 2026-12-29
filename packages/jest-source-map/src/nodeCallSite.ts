/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {getCallSites} from 'node:util';
import type {CallSite} from './types';

/** The frame `level` frames above the caller, at its generated position. */
export function getNodeCallSite(level: number): CallSite {
  const levelAfterThisCall = level + 1;
  const {columnNumber, functionName, lineNumber, scriptName} = getCallSites(
    levelAfterThisCall + 1,
    {sourceMap: false},
  )[levelAfterThisCall];

  return {columnNumber, functionName, lineNumber, scriptName};
}
