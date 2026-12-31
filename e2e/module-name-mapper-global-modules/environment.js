/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const describeModules = require('@app/describe');
const {TestEnvironment} = require('jest-environment-node');

console.log(describeModules('environment.js'));

module.exports = TestEnvironment;
