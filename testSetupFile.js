/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fc from 'fast-check';
import {jest} from '@jest/globals';

// Lets `--seed` reproduce a failure in a property test.
fc.configureGlobal({seed: jest.getSeed()});
