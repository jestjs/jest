/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import loadMockResolver, {type MockResolver} from '../loadMockResolver';

const fixture = (name: string) =>
  path.join(__dirname, '__fixtures__', `${name}.js`);

describe('loadMockResolver', () => {
  it('resolves between modules and mocks', () => {
    const resolver = loadMockResolver(fixture('mockResolver'));

    expect(resolver.resolveMockPath('/app/src/a.js')).toBe('/app/mocks/a.js');
    expect(resolver.resolveModulePath('/app/mocks/a.js')).toBe('/app/src/a.js');
    expect(resolver.resolveModulePath('/app/src/a.js')).toBeNull();
  });

  it('does not let a module be its own mock', () => {
    const resolver = loadMockResolver(fixture('mockResolver'));

    expect(resolver.resolveMockPath('/app/lib/a.js')).toBeNull();
  });

  it('throws if a function is missing', () => {
    expect(() =>
      loadMockResolver(fixture('mockResolver-missing-resolveModulePath')),
    ).toThrow(
      'Custom mock resolver must implement a `resolveModulePath` as a function.',
    );
  });

  it('throws if the functions are inconsistent', () => {
    expect(() =>
      loadMockResolver(fixture('mockResolver-inconsistent-fns')),
    ).toThrow(
      "Custom mock resolver functions must transform paths consistently, i.e. expects resolveModulePath(resolveMockPath('/app/src/example.js')) === '/app/src/example.js', but received null",
    );
  });

  describe('results of the custom functions', () => {
    const resolverPath = fixture('mockResolver');
    const custom: MockResolver = require(resolverPath);
    const resolver = loadMockResolver(resolverPath);

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it.each(['lodash', 'lodash/fp', '@scope/pkg/sub', '/app/src/a.js'])(
      'accepts the module %s',
      modulePath => {
        jest.spyOn(custom, 'resolveModulePath').mockReturnValue(modulePath);

        expect(resolver.resolveModulePath('/app/mocks/a.js')).toBe(modulePath);
      },
    );

    it('removes the `node:` prefix, since mocks are looked up without it', () => {
      jest.spyOn(custom, 'resolveModulePath').mockReturnValue('node:fs');

      expect(resolver.resolveModulePath('/app/mocks/fs.js')).toBe('fs');
    });

    it.each([
      [false, 'false'],
      ['./mocks/a.js', "'./mocks/a.js'"],
      ['mocks/a.js', "'mocks/a.js'"],
    ])('throws if `resolveMockPath` returns %p', (result, printed) => {
      jest
        .spyOn(custom, 'resolveMockPath')
        .mockReturnValue(result as string | null);

      expect(() => resolver.resolveMockPath('/app/src/a.js')).toThrow(
        `Custom mock resolver ${resolverPath} must return an absolute path or null from resolveMockPath('/app/src/a.js'), but it returned ${printed}`,
      );
    });

    it.each([
      [false, 'false'],
      ['./a.js', "'./a.js'"],
      ['../src/a.js', "'../src/a.js'"],
      ['', "''"],
    ])('throws if `resolveModulePath` returns %p', (result, printed) => {
      jest
        .spyOn(custom, 'resolveModulePath')
        .mockReturnValue(result as string | null);

      expect(() => resolver.resolveModulePath('/app/mocks/a.js')).toThrow(
        `Custom mock resolver ${resolverPath} must return an absolute path, the name of a Node module or null from resolveModulePath('/app/mocks/a.js'), but it returned ${printed}`,
      );
    });

    it.each(['resolveMockPath', 'resolveModulePath'] as const)(
      'says which resolver and file an error in `%s` comes from',
      functionName => {
        const cause = new Error('oops');
        jest.spyOn(custom, functionName).mockImplementation(() => {
          throw cause;
        });

        expect(() => resolver[functionName]('/app/src/a.js')).toThrow(
          expect.objectContaining({
            cause,
            message: expect.stringMatching(
              /mockResolver\.js threw an error in resolve\w+\('\/app\/src\/a\.js'\).*\n {2}Error: oops$/,
            ),
          }),
        );
      },
    );
  });
});
