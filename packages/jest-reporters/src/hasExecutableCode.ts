/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// What transformers leave behind for a file that only holds types
const NOT_EXECUTABLE = [
  // Whitespace and line breaks
  /\s+/y,
  // Semicolons, including those that end the statements below
  /;/y,
  // Line comments, such as `//# sourceMappingURL=types.js.map`
  /\/\/.*/y,
  // Block comments, such as license headers
  /\/\*[\s\S]*?\*\//y,
  // The strict mode directive: `'use strict'`
  /(["'])use strict\1/y,
  // The marker that keeps a file without imports or exports a module: `export {}`
  /export\s*\{\s*\}/y,
  // The CommonJS marker for a compiled ES module:
  // `Object.defineProperty(exports, '__esModule', {value: true})`
  /Object\.defineProperty\(\s*exports\s*,\s*(["'])__esModule\1\s*,\s*\{\s*value\s*:\s*(?:true|!0),?\s*\}\s*\)/y,
];

function skipNotExecutable(code: string, position: number): number {
  for (const pattern of NOT_EXECUTABLE) {
    pattern.lastIndex = position;
    if (pattern.test(code)) {
      return pattern.lastIndex;
    }
  }
  return position;
}

export default function hasExecutableCode(code: string): boolean {
  let position = 0;
  while (position < code.length) {
    const nextPosition = skipNotExecutable(code, position);
    if (nextPosition === position) {
      return true;
    }
    position = nextPosition;
  }
  return false;
}
