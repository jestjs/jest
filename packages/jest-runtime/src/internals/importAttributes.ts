/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {ImportAttributes} from './moduleTypes';

function isJsonModule(modulePath: string): boolean {
  return (
    modulePath.endsWith('.json') ||
    modulePath.startsWith('data:application/json')
  );
}

// Avoid dumping the full payload of data: URIs (or other very long specifiers)
// into stderr.
function describeForError(modulePath: string): string {
  if (modulePath.startsWith('data:')) {
    const comma = modulePath.indexOf(',');
    if (comma > 0) return `${modulePath.slice(0, comma)},…`;
  }
  return modulePath;
}

function makeImportAttributeError(
  code:
    | 'ERR_IMPORT_ATTRIBUTE_UNSUPPORTED'
    | 'ERR_IMPORT_ATTRIBUTE_MISSING'
    | 'ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE',
  message: string,
): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new TypeError(message);
  error.code = code;
  return error;
}

// Mirrors Node's `validateAttributes` in lib/internal/modules/esm/assert.js.
export class ImportAttributeValidator {
  validate(
    modulePath: string,
    attributes: ImportAttributes,
    referencingIdentifier: string,
  ): void {
    for (const [key, value] of Object.entries(attributes)) {
      if (key !== 'type') {
        throw makeImportAttributeError(
          'ERR_IMPORT_ATTRIBUTE_UNSUPPORTED',
          `Import attribute "${key}" with value "${value}" is not supported (importing "${modulePath}" from ${referencingIdentifier})`,
        );
      }
    }

    const declaredType = attributes.type;
    const isJson = isJsonModule(modulePath);

    if (isJson) {
      if (declaredType === undefined) {
        throw makeImportAttributeError(
          'ERR_IMPORT_ATTRIBUTE_MISSING',
          `Module "${describeForError(modulePath)}" needs an import attribute of "type: json" (imported from ${referencingIdentifier})`,
        );
      }
      if (declaredType !== 'json') {
        throw makeImportAttributeError(
          'ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE',
          `Module "${modulePath}" is not of type "${declaredType}"`,
        );
      }
      return;
    }

    // Non-JSON (implicit-type) module. Per HTML spec, the default type cannot
    // be re-asserted, so any explicit `type` attribute is rejected.
    if (declaredType !== undefined) {
      throw makeImportAttributeError(
        'ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE',
        `Module "${modulePath}" is not of type "${declaredType}"`,
      );
    }
  }
}
