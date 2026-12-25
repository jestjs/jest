/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

Promise.reject(new Error('rejected while loading the test file'));

throw new Error('thrown while loading the test file');
