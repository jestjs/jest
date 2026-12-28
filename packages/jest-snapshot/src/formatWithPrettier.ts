/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {processPrettierAst} from './utils';

type Prettier = typeof import('prettier');

async function getInferredParser(prettier: Prettier, filepath: string) {
  const fileInfo = await prettier.getFileInfo(filepath);

  return fileInfo.inferredParser;
}

export default async function formatWithPrettier(
  prettierPath: string,
  filepath: string,
  sourceFileWithSnapshots: string,
  snapshotMatcherNames: Array<string>,
): Promise<string> {
  // One worker formats for every project, and each can have its own Prettier.
  const prettier: Prettier = require(
    /*webpackIgnore: true*/
    require.resolve(prettierPath, {
      [Symbol.for('jest-resolve-outside-vm-option')]: true,
    }),
  );

  const config = await prettier.resolveConfig(filepath, {
    editorconfig: true,
  });

  const inferredParser: string | null =
    typeof config?.parser === 'string'
      ? config.parser
      : await getInferredParser(prettier, filepath);

  if (!inferredParser) {
    throw new Error(`Could not infer Prettier parser for file ${filepath}`);
  }

  sourceFileWithSnapshots = await prettier.format(sourceFileWithSnapshots, {
    ...config,
    filepath,
    parser: inferredParser,
  });

  const {ast, text: parsedSourceFileWithSnapshots} =
    // @ts-expect-error private API
    await prettier.__debug.parse(sourceFileWithSnapshots, {
      ...config,
      filepath,
      originalText: sourceFileWithSnapshots,
      parser: inferredParser,
    });
  // The resolved config only has the options that the project sets, so add the
  // default of the one that the indentation depends on.
  processPrettierAst(ast, {tabWidth: 2, ...config}, snapshotMatcherNames);
  // Snapshots have now been inserted. Run prettier to make sure that the code is
  // formatted, except snapshot indentation. Snapshots cannot be formatted until
  // after the initial format because we don't know where the call expression
  // will be placed (specifically its indentation), so we have to do two
  // prettier.format calls back-to-back.
  // @ts-expect-error private API
  const formatAST = await prettier.__debug.formatAST(ast, {
    ...config,
    filepath,
    originalText: parsedSourceFileWithSnapshots,
    parser: inferredParser,
  });
  return formatAST.formatted;
}
