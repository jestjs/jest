/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

import {diff} from '../';
import {noColor} from '../normalizeDiffOptions';

test('shows the difference between files', () => {
  expect(
    diff(new File(['a'], 'a.png'), new File(['a'], 'b.png'), {
      aColor: noColor,
      bColor: noColor,
      commonColor: noColor,
      omitAnnotationLines: true,
    }),
  ).toBe(
    [
      '  File {',
      '-   "name": "a.png",',
      '+   "name": "b.png",',
      '    "size": 1,',
      '    "type": "",',
      '  }',
    ].join('\n'),
  );
});
