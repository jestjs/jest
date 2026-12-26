/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const firstError = new Error('first error');
const secondError = new Error('second error', {cause: firstError});
firstError.cause = secondError;

throw firstError;
