/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import './tla-link-error-sideeffect.mjs';
// eslint-disable-next-line import-x/named
import {missing} from './a.mjs';

await Promise.resolve();

export {missing};
