/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import hasExecutableCode from '../hasExecutableCode';

describe('hasExecutableCode', () => {
  it.each([
    ['an empty file', ''],
    ['whitespace', ' \t\r\n\n'],
    ['a line comment', '// only types'],
    ['a block comment', '/**\n * Copyright\n * run();\n */\n'],
    ['consecutive comments', '/* a *//* b */// c\n// d'],
    ['a strict mode directive', "'use strict';"],
    ['an empty export', 'export {};\n'],
    ['an empty export with a space', 'export { }'],
    [
      'an ES module with a source map comment',
      'export {};\n//# sourceMappingURL=types.js.map',
    ],
    [
      'a CommonJS module',
      '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\n',
    ],
    [
      'a CommonJS module with the marker on several lines',
      '"use strict";\n\nObject.defineProperty(exports, "__esModule", {\n  value: true,\n});',
    ],
    [
      'a minified CommonJS module',
      '"use strict";Object.defineProperty(exports,"__esModule",{value:!0});',
    ],
    [
      'a CommonJS module with Windows line endings',
      "'use strict';\r\nObject.defineProperty(exports, '__esModule', {value: true});\r\n// end\r\n",
    ],
  ])('finds no code in %s', (_, code) => {
    expect(hasExecutableCode(code)).toBe(false);
  });

  it.each([
    ['a statement', 'run();'],
    ['a statement after comments', '/* a */ // b\nrun();'],
    ['a statement between comments', '/* a */ run(); /* b */'],
    ['a statement after an empty export', 'export {};\nrun();'],
    ['a statement after the strict mode directive', "'use strict';\nrun();"],
    ['an expression that starts with a directive', "'use strict' + run();"],
    ['an import', "import './a';"],
    ['a named export', 'export {a};'],
    ['a re-export', "export {a} from './a';"],
    ['an empty re-export', "export {} from './a';"],
    ['a default export', 'export default {};'],
    ['an empty class', 'class MyError extends Error {}'],
    [
      'a CommonJS export',
      '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\nexports.a = void 0;',
    ],
    [
      'another property on `exports`',
      "Object.defineProperty(exports, 'a', {value: true});",
    ],
    ['a string that contains a comment', "'/* a */';"],
    ['a regular expression', '/a/.test(b);'],
    ['an unclosed comment', '/* a'],
  ])('finds code in %s', (_, code) => {
    expect(hasExecutableCode(code)).toBe(true);
  });

  // With quadratic matching these would run into the test timeout
  it.each([
    ['an unclosed comment', `/*${'*'.repeat(1_000_000)}`],
    ['an unfinished export', `export${' '.repeat(1_000_000)}`],
    [
      'an unfinished module marker',
      `Object.defineProperty(${' '.repeat(1_000_000)}exports${' '.repeat(1_000_000)}`,
    ],
  ])('handles %s of a million characters', (_, code) => {
    expect(hasExecutableCode(code)).toBe(true);
  });
});
