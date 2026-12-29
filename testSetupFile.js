/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* global jest */

import * as fc from 'fast-check';

// Lets `--seed` reproduce a failure in a property test.
fc.configureGlobal({seed: jest.getSeed()});
