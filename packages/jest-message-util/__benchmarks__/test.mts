/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * To start the test, build the repo and run:
 *   FORCE_COLOR=1 node --allow-natives-syntax packages/jest-message-util/__benchmarks__/test.mts
 *
 * Without colors, code frames are not highlighted.
 */

import * as assert from 'node:assert';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Suite} from 'bench-node';
import {
  formatErrorStack,
  getStackTraceLines,
  separateMessageFromStack,
} from 'jest-message-util';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const suite = new Suite({reporter: createTableReporter('ms')});

const rootDir = fs.mkdtempSync(join(tmpdir(), 'jest-message-util-'));

const config = {
  rootDir,
  testMatch: ['**/__tests__/**/*.?([mc])[jt]s?(x)', '**/?(*.)+(spec|test).js'],
};

const writeTestFile = (lineCount: number) => {
  const filename = join(rootDir, `${lineCount}.test.js`);
  const lines = Array.from(
    {length: lineCount},
    (_, i) =>
      `  expect(getValue(${i}, 'text')).toBe(\`value \${${i}}\`); // note`,
  );
  fs.writeFileSync(filename, lines.join('\n'));
  return filename;
};

const getStack = (message: string, filename: string, line: number) =>
  [
    `Error: ${message}`,
    `    at Object.toBe (${filename}:${line}:5)`,
    `    at helper (${join(rootDir, 'src', 'helper.js')}:10:3)`,
    '    at Array.map (<anonymous>)',
    `    at load (${join(rootDir, 'src', 'load.js')}:100:30)`,
    '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
    `    at run (${join(rootDir, 'node_modules', 'jest-circus', 'build', 'run.js')}:246:5)`,
  ].join('\n');

for (const lineCount of [100, 2000]) {
  const filename = writeTestFile(lineCount);
  for (const line of [20, lineCount - 20]) {
    const stack = getStack('failed', filename, line);
    suite.add(`format error, line ${line} of ${lineCount}`, () => {
      const formatted = formatErrorStack(
        stack,
        config,
        {noStackTrace: false},
        filename,
      );
      assert.ok(formatted.includes('getValue'));
    });
  }
}

const filename = join(rootDir, '100.test.js');
const stack = getStack('failed', filename, 20);
suite.add('format error, no code frame', () => {
  const formatted = formatErrorStack(
    stack,
    config,
    {noCodeFrame: true, noStackTrace: false},
    filename,
  );
  assert.ok(formatted.includes('helper.js'));
});
suite.add('remove internal stack lines', () => {
  const lines = getStackTraceLines(stack);
  assert.ok(lines.some(line => line.includes('helper.js')));
  assert.ok(lines.every(line => !line.includes('node:internal')));
});

const longMessage = Array.from(
  {length: 2000},
  (_, i) => `    "key ${i}": "value ${i}",`,
).join('\n');
const longStack = getStack(longMessage, filename, 20);
suite.add('separate message of 2000 lines from stack', () => {
  const {message} = separateMessageFromStack(longStack);
  assert.ok(message.endsWith('"value 1999",'));
});

try {
  await suite.run();
} finally {
  fs.rmSync(rootDir, {recursive: true});
}
