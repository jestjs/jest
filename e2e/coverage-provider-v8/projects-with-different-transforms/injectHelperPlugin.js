/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

module.exports = ({template}) => ({
  visitor: {
    Program(program) {
      program.unshiftContainer(
        'body',
        template.statement
          .ast`function injected(a, b, c) { return [a, b, c].filter(Boolean).join('----------'); }`,
      );
    },
  },
});
