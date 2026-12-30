/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import './throwing-sibling-esm.mjs';
import {observed} from './requires-throwing-sibling.cjs';

export {observed};
