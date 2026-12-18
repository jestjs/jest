/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* global afterAll */

const v8 = require('node:v8');
const vm = require('node:vm');
const fs = require('graceful-fs');

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

afterAll(() => {
  gc();
  gc({execution: 'sync', flavor: 'last-resort', type: 'major'});
  if (process.env.HEAP_OUT) {
    fs.appendFileSync(
      process.env.HEAP_OUT,
      `${Math.round(process.memoryUsage().heapUsed / 1_048_576)}\n`,
    );
  }
});
