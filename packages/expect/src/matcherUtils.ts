/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {iterableEquality, subsetEquality} from '@jest/expect-utils';
import * as jestMatcherUtils from 'jest-matcher-utils';
import type {MatcherUtils} from './types';

export const matcherUtils: MatcherUtils['utils'] = Object.freeze({
  ...jestMatcherUtils,
  iterableEquality,
  subsetEquality,
});
