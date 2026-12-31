/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

function describeNumber(value) {
  if (value > 0) {
    return 'positive';
  }
  if (value < 0) {
    return 'negative';
  }
  return 'zero';
}

const double = value => value * 2;

const halve = value => (value === 0 ? 0 : value / 2);

module.exports = {describeNumber, double, halve};
