/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'native-source-maps');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('a global setup keeps a string that looks like a source map comment', () => {
  const comment = '//# sourceMappingURL=file:///saved.map';
  writeFiles(DIR, {
    '__tests__/test.js': `
      test('has the same string', () => {
        expect(process.env.COMMENT).toBe(${JSON.stringify(`\n${comment}`)});
      });
    `,
    'globalSetup.js': `module.exports = () => {\n  process.env.COMMENT = \`\n${comment}\`;\n};\n`,
    'package.json': JSON.stringify({
      jest: {
        globalSetup: '<rootDir>/globalSetup.js',
        transform: {'globalSetup\\.js$': '<rootDir>/transformer.js'},
      },
    }),
    'transformer.js': `
      module.exports = {
        process: (code, filename) => ({
          code,
          map: {mappings: 'AAAA', names: [], sources: [filename], version: 3},
        }),
      };
    `,
  });

  // The second run reads the transformed code from the cache.
  for (let run = 0; run < 2; run++) {
    const {exitCode} = runJest(DIR, [
      `--cacheDirectory=${path.join(DIR, 'cache')}`,
    ]);

    expect(exitCode).toBe(0);
  }
});

test('errors in a global setup have the original line with `--enable-source-maps`', () => {
  writeFiles(DIR, {
    '__tests__/test.js': "test('passes', () => {});",
    'globalSetup.js': `
      module.exports = () => {
        throw new Error('setup failed');
      };
    `,
    'package.json': JSON.stringify({
      jest: {
        globalSetup: '<rootDir>/globalSetup.js',
        transform: {'globalSetup\\.js$': '<rootDir>/transformer.js'},
      },
    }),
    // Moves the code down by three lines.
    'transformer.js': `
      module.exports = {
        process(source, filename) {
          const map = JSON.stringify({
            mappings: ';;;AAAA' + ';AACA'.repeat(source.split('\\n').length - 1),
            names: [],
            sources: [filename],
            sourcesContent: [source],
            version: 3,
          });
          const inlineMap = Buffer.from(map).toString('base64');
          return {
            code: \`\\n\\n\\n\${source}\\n//# sourceMappingURL=data:application/json;base64,\${inlineMap}\`,
          };
        },
      };
    `,
  });

  // The second run reads the transformed code from the cache.
  for (let run = 0; run < 2; run++) {
    const {exitCode, stderr} = runJest(
      DIR,
      [`--cacheDirectory=${path.join(DIR, 'cache')}`],
      {nodeOptions: '--enable-source-maps'},
    );

    expect(stderr).toContain('setup failed');
    expect(stderr).toContain('globalSetup.js:2:1)');
    expect(exitCode).toBe(1);
  }
});
