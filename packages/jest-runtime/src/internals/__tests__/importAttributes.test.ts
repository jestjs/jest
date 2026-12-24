/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {ImportAttributeValidator} from '../importAttributes';

describe('ImportAttributeValidator', () => {
  let validator: ImportAttributeValidator;
  beforeEach(() => {
    validator = new ImportAttributeValidator();
  });

  // Distinct paths per test keep assertions and failure output unambiguous.
  let counter = 0;
  const uniquePaths = () => {
    counter += 1;
    return {
      js: `/test-${counter}.js`,
      json: `/test-${counter}.json`,
      referencer: `/referencer-${counter}.mjs`,
    };
  };

  describe('JSON modules', () => {
    test('accepts type: json', () => {
      const {json, referencer} = uniquePaths();
      expect(() =>
        validator.validate(json, {type: 'json'}, referencer),
      ).not.toThrow();
    });

    test('throws ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE when type is wrong', () => {
      const {json, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(json, {type: 'css'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error).not.toBeNull();
      expect(error).toBeInstanceOf(TypeError);
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE');
      expect(error?.message).toMatch(/not of type "css"/);
    });

    test('throws ERR_IMPORT_ATTRIBUTE_MISSING when no attribute is present', () => {
      const {json, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(json, {}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error).toBeInstanceOf(TypeError);
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_MISSING');
      expect(error?.message).toContain(
        `Module "${json}" needs an import attribute of "type: json"`,
      );
      expect(error?.message).toContain(referencer);
    });

    test('treats data:application/json URIs as JSON modules', () => {
      const {referencer} = uniquePaths();
      const dataUri = 'data:application/json,{"x":1}';
      // type: 'json' is accepted
      expect(() =>
        validator.validate(dataUri, {type: 'json'}, referencer),
      ).not.toThrow();
      // Wrong type is rejected
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(dataUri, {type: 'css'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE');
    });

    test('truncates data: URI payload in the missing-attribute error', () => {
      const {referencer} = uniquePaths();
      const huge = 'a'.repeat(10_000);
      const dataUri = `data:application/json,${encodeURIComponent(huge)}`;
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(dataUri, {}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_MISSING');
      expect(error?.message).toContain('data:application/json,…');
      expect(error?.message).not.toContain(huge);
    });
  });

  describe('non-JSON modules', () => {
    test('accepts no attributes', () => {
      const {js, referencer} = uniquePaths();
      expect(() => validator.validate(js, {}, referencer)).not.toThrow();
    });

    test('throws ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE when type is set', () => {
      const {js, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(js, {type: 'javascript'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE');
      expect(error?.message).toMatch(/not of type "javascript"/);
    });

    test('throws when type: json is asserted on non-JSON', () => {
      const {js, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(js, {type: 'json'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE');
    });
  });

  describe('unknown attribute keys', () => {
    test('throws ERR_IMPORT_ATTRIBUTE_UNSUPPORTED on a JSON module', () => {
      const {json, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(json, {cache: 'no-store', type: 'json'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_UNSUPPORTED');
      expect(error?.message).toMatch(/Import attribute "cache"/);
    });

    test('throws ERR_IMPORT_ATTRIBUTE_UNSUPPORTED on a non-JSON module', () => {
      const {js, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(js, {foo: 'bar'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_UNSUPPORTED');
    });

    test('rejects unknown key before reporting type-mismatch', () => {
      // Unknown-key check is first per Node's `validateAttributes` order.
      const {json, referencer} = uniquePaths();
      let error: NodeJS.ErrnoException | null = null;
      try {
        validator.validate(json, {nonsense: 'x', type: 'css'}, referencer);
      } catch (error_) {
        error = error_ as NodeJS.ErrnoException;
      }
      expect(error?.code).toBe('ERR_IMPORT_ATTRIBUTE_UNSUPPORTED');
    });
  });
});
