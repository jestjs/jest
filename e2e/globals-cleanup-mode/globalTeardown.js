/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const os = require('node:os');

const describeProperty = value => {
  const descriptor = Object.getOwnPropertyDescriptor(value, 'foo');
  if (!descriptor) {
    return 'deleted';
  }
  return descriptor.get ? 'warns' : 'kept';
};

module.exports = () => {
  const results = Object.entries(os.savedGlobals)
    .map(([name, value]) => `${name}: ${describeProperty(value)}`)
    .sort();
  console.log(results.join('\n'));
};
