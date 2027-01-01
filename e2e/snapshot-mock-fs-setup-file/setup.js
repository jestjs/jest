/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const fs = require('node:fs');

const {existsSync} = fs;

// This is the module that Jest itself uses, so every other file gets the real
// function.
fs.existsSync = file =>
  file.endsWith('.snap') ? false : existsSync.call(fs, file);
