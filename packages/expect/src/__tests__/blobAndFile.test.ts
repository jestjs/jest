/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import jestExpect from '../';

// The classes of Node. `toEqual-dom.test.ts` covers those of jsdom.
describe('Blob and File', () => {
  const create = (lastModified: number, name = 'a.txt') =>
    new File(['a'], name, {lastModified});

  test('files that were created at different times are equal', () => {
    const file = create(1);
    const later = create(2);

    jestExpect(file).toEqual(later);
    jestExpect(file).toStrictEqual(later);
    jestExpect({file}).toMatchObject({file: later});
    jestExpect({file}).toEqual(jestExpect.objectContaining({file: later}));
    jestExpect([file]).toContainEqual(later);
  });

  test('files with different names or properties are not equal', () => {
    const file = create(1);

    for (const other of [
      create(1, 'b.txt'),
      Object.assign(create(1), {path: 'b/a.txt'}),
    ]) {
      jestExpect(file).not.toEqual(other);
      jestExpect(file).not.toStrictEqual(other);
      jestExpect({file}).not.toMatchObject({file: other});
    }
  });

  test('symbols are ignored', () => {
    const state = Symbol('state');
    const withState = <T extends Blob>(blob: T, value: number) =>
      Object.assign(blob, {[state]: {value}});

    for (const createBlob of [() => create(1), () => new Blob(['a'])]) {
      jestExpect(withState(createBlob(), 1)).toEqual(
        withState(createBlob(), 2),
      );
      jestExpect({blob: withState(createBlob(), 1)}).toMatchObject({
        blob: withState(createBlob(), 2),
      });
    }
    jestExpect({[state]: 1}).not.toEqual({[state]: 2});
  });
});
