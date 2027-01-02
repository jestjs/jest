/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import './first.mjs';
import './second.mjs';
import './common.cjs';
import './data.json' with {type: 'json'};
import 'node:path';
import wait from '../wait.js';

wait(20);

export {answer} from './data.mjs';
