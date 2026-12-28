/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {g} from './imports-js.wasm';
import {calls} from './wasm-js-dep.mjs';

g();

export const callsAfterImport = calls;
