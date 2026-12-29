/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

const cause = new Error('Original failure');
Promise.reject(new Error('Rejected while loading', {cause}));

test('passes', () => {});
