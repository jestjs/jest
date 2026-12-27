/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('./sibling-mocked-with-esm-syntax.js');

exports.load = () => import('./sibling-mocked-with-esm-syntax.js');
