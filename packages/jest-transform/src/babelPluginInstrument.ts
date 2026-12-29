/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {NodePath, PluginObj, PluginPass, types} from '@babel/core';
import {programVisitor} from 'istanbul-lib-instrument';
import {tryRealpath} from 'jest-util';

// The published types describe an older version of `programVisitor`.
type ProgramVisitor = (
  babelTypes: typeof types,
  filename: string | undefined,
  options: {inputSourceMap?: object | null},
) => {
  enter: (path: NodePath<types.Program>) => void;
  exit: (path: NodePath<types.Program>) => void;
};

type State = PluginPass & {
  instrumenter: ReturnType<ProgramVisitor>;
  opts: {inputSourceMap?: object | null};
};

// Matches `cov_abc().s[0]++`, and `f` for functions.
const isCounter = (node: types.Node) =>
  node.type === 'UpdateExpression' &&
  node.argument.type === 'MemberExpression' &&
  node.argument.object.type === 'MemberExpression' &&
  node.argument.object.property.type === 'Identifier' &&
  /^[fs]$/.test(node.argument.object.property.name) &&
  node.argument.object.object.type === 'CallExpression' &&
  node.argument.object.object.callee.type === 'Identifier' &&
  node.argument.object.object.callee.name.startsWith('cov_');

// `programVisitor` skips a file that already had counters, but not if another
// plugin adds them while Babel handles the file. Only those have no location.
function assertNotCounted(
  {traverseFast}: typeof types,
  program: types.Program,
) {
  traverseFast(program, node => {
    if (!node.loc && isCounter(node)) {
      throw new Error(
        'The Babel config uses `babel-plugin-istanbul`, but Jest already adds the same counters to collect coverage, so everything would be counted twice. Remove the plugin from the Babel config that Jest uses.',
      );
    }
  });
}

/**
 * Adds Istanbul's counters to every file it gets, so only use it for files that
 * `shouldInstrument` selected. It takes the source map that Babel read from the
 * file, unless `inputSourceMap` is set.
 */
export default function babelPluginInstrument(babel: {
  types: typeof types;
}): PluginObj<State> {
  return {
    visitor: {
      Program: {
        enter(path, state) {
          assertNotCounted(babel.types, path.node);

          const {file, filename, opts} = state;
          const inputSourceMap =
            'inputSourceMap' in opts
              ? opts.inputSourceMap
              : (file.inputMap as {sourcemap: object} | null)?.sourcemap;

          state.instrumenter = (programVisitor as unknown as ProgramVisitor)(
            babel.types,
            // Coverage is reported for the real path.
            filename == null ? filename : tryRealpath(filename),
            {inputSourceMap},
          );
          state.instrumenter.enter(path);
          path.scope.crawl();
        },
        exit(path, state) {
          state.instrumenter.exit(path);
        },
      },
    },
  };
}
