/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {V8Coverage} from 'collect-v8-coverage';
import * as fs from 'graceful-fs';
import {type FileCoverage, createFileCoverage} from 'istanbul-lib-coverage';
import {readInitialCoverage} from 'istanbul-lib-instrument';
import {createScriptTransformer, shouldInstrument} from '@jest/transform';
import type {Config} from '@jest/types';

type SingleV8Coverage = V8Coverage[number];

export type CoverageWorkerResult =
  | {
      kind: 'BabelCoverage' | 'EmptyCoverage';
      coverage: FileCoverage;
    }
  | {
      kind: 'V8Coverage';
      result: SingleV8Coverage;
    };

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

function hasExecutableCode(code: string): boolean {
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

export default async function generateEmptyCoverage(
  source: string,
  filename: string,
  globalConfig: Config.GlobalConfig,
  config: Config.ProjectConfig,
  changedFiles?: Set<string>,
  sourcesRelatedToTestsInChangedFiles?: Set<string>,
): Promise<CoverageWorkerResult | null> {
  const coverageOptions = {
    changedFiles,
    collectCoverage: globalConfig.collectCoverage,
    collectCoverageFrom: globalConfig.collectCoverageFrom,
    coverageProvider: globalConfig.coverageProvider,
    globalRootDir: globalConfig.rootDir,
    sourcesRelatedToTestsInChangedFiles,
  };
  let coverageWorkerResult: CoverageWorkerResult | null = null;
  if (shouldInstrument(filename, coverageOptions, config)) {
    const scriptTransformer = await createScriptTransformer(config);
    const transformOptions = {
      supportsDynamicImport: true,
      supportsExportNamespaceFrom: true,
      supportsStaticESM: true,
      supportsTopLevelAwait: true,
    };

    if (coverageOptions.coverageProvider === 'v8') {
      let code = source;
      try {
        ({code} = await scriptTransformer.transformSourceAsync(
          filename,
          source,
          {...transformOptions, instrument: false},
        ));
      } catch {
        // A file that cannot be transformed is still an untested file.
      }

      if (!hasExecutableCode(code)) {
        return {coverage: createFileCoverage(filename), kind: 'EmptyCoverage'};
      }

      const stat = fs.statSync(filename);
      return {
        kind: 'V8Coverage',
        result: {
          functions: [
            {
              functionName: '(empty-report)',
              isBlockCoverage: true,
              ranges: [
                {
                  count: 0,
                  endOffset: stat.size,
                  startOffset: 0,
                },
              ],
            },
          ],
          scriptId: '0',
          url: filename,
        },
      };
    }

    // Transform file with instrumentation to make sure initial coverage data is well mapped to original code.
    const {code} = await scriptTransformer.transformSourceAsync(
      filename,
      source,
      {...transformOptions, instrument: true},
    );
    // TODO: consider passing AST
    const extracted = readInitialCoverage(code);
    // Check extracted initial coverage is not null, this can happen when using /* istanbul ignore file */
    if (extracted) {
      coverageWorkerResult = {
        coverage: createFileCoverage(extracted.coverageData),
        kind: 'BabelCoverage',
      };
    }
  }
  return coverageWorkerResult;
}
