/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

// This plugin exists to make sure that we use a `Promise` that has not been messed with by user code.
// Might consider extending this to other globals as well in the future

module.exports = ({template, types}) => {
  const promiseDeclaration = template(`
    var Promise = globalThis[Symbol.for('jest-native-promise')] || globalThis.Promise;
  `);
  const symbolDeclaration = template(`
    var Symbol = globalThis['jest-symbol-do-not-touch'] || globalThis.Symbol;
  `);
  const nowDeclaration = template(`
    var jestNow = globalThis[Symbol.for('jest-native-now')] || globalThis.Date.now;
  `);
  const fsReadFileDeclaration = template(`
    var jestReadFile = globalThis[Symbol.for('jest-native-read-file')] || fs.readFileSync;
  `);
  const fsWriteFileDeclaration = template(`
    var jestWriteFile = globalThis[Symbol.for('jest-native-write-file')] || fs.writeFileSync;
  `);
  const fsExistsFileDeclaration = template(`
    var jestExistsFile = globalThis[Symbol.for('jest-native-exists-file')] || fs.existsSync;
  `);

  const renamedGlobals = {
    Array: {
      declaration: template(`
        var jestArray = globalThis[Symbol.for('jest-native-array')] || globalThis.Array;
      `),
      localName: 'jestArray',
    },
    ArrayBuffer: {
      declaration: template(`
        var jestArrayBuffer = globalThis[Symbol.for('jest-native-array-buffer')] || globalThis.ArrayBuffer;
      `),
      localName: 'jestArrayBuffer',
    },
    Object: {
      declaration: template(`
        var jestObject = globalThis[Symbol.for('jest-native-object')] || globalThis.Object;
      `),
      localName: 'jestObject',
    },
  };

  return {
    name: 'jest-native-globals',
    visitor: {
      // Babel adds `Object.defineProperty(exports, ...)` above the declarations
      // when it leaves the program. Renaming on entry leaves that call alone.
      Program(programPath) {
        const usedNames = new Set();
        programPath.traverse({
          ReferencedIdentifier(path) {
            const {name} = path.node;
            if (
              !Object.hasOwn(renamedGlobals, name) ||
              path.scope.hasBinding(name, true)
            ) {
              return;
            }

            usedNames.add(name);
            path.replaceWith(types.identifier(renamedGlobals[name].localName));
          },
        });
        if (usedNames.size > 0) {
          programPath.unshiftContainer('body', [
            symbolDeclaration(),
            ...Array.from(usedNames, name =>
              renamedGlobals[name].declaration(),
            ),
          ]);
        }
      },
      ReferencedIdentifier(path, state) {
        if (path.node.name === 'Promise' && !state.jestInjectedPromise) {
          state.jestInjectedPromise = true;
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', promiseDeclaration());
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', symbolDeclaration());
        }
        if (path.node.name === 'Symbol' && !state.jestInjectedSymbol) {
          state.jestInjectedSymbol = true;
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', symbolDeclaration());
        }
        if (
          path.node.name === 'Date' &&
          path.parent.property &&
          path.parent.property.name === 'now'
        ) {
          if (!state.jestInjectedNow) {
            state.jestInjectedNow = true;
            path
              .findParent(p => p.isProgram())
              .unshiftContainer('body', nowDeclaration());
            path
              .findParent(p => p.isProgram())
              .unshiftContainer('body', symbolDeclaration());
          }

          path.parentPath.replaceWithSourceString('jestNow');
        }
        if (!(
          path.node.name === 'fs' &&
          path.parent.property &&
          ['readFileSync', 'writeFileSync', 'existsSync'].includes(
            path.parent.property.name,
          )
        )) {
          return;
        }

        if (
          !state.jestInjectedRead &&
          path.parent.property.name === 'readFileSync'
        ) {
          state.jestInjectedRead = true;
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', fsReadFileDeclaration());
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', symbolDeclaration());

          path.parentPath.replaceWithSourceString('jestReadFile');
        }
        if (
          !state.jestInjectedWrite &&
          path.parent.property.name === 'writeFileSync'
        ) {
          state.jestInjectedWrite = true;
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', fsWriteFileDeclaration());
          path
            .findParent(p => p.isProgram())
            .unshiftContainer('body', symbolDeclaration());

          path.parentPath.replaceWithSourceString('jestWriteFile');
        }
        if (
          state.jestInjectedExists ||
          path.parent.property.name !== 'existsSync'
        ) {
          return;
        }

        state.jestInjectedExists = true;
        path
          .findParent(p => p.isProgram())
          .unshiftContainer('body', fsExistsFileDeclaration());
        path
          .findParent(p => p.isProgram())
          .unshiftContainer('body', symbolDeclaration());

        path.parentPath.replaceWithSourceString('jestExistsFile');
      },
    },
  };
};
