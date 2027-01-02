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

  test('`objectContaining` compares a file or blob itself', () => {
    const {objectContaining} = jestExpect;
    const blob = new Blob(['a'], {type: 'text/plain'});

    jestExpect(create(1)).toEqual(objectContaining(create(2)));
    jestExpect(Object.assign(create(1), {path: 'a'})).toEqual(
      objectContaining(create(2)),
    );
    jestExpect(blob).toEqual(objectContaining(blob.slice(0, 1, blob.type)));

    for (const sample of [create(1), blob]) {
      for (const other of [
        {},
        null,
        create(1, 'b.txt'),
        new File(['aa'], 'a.txt'),
        new Blob(['aa'], {type: 'text/plain'}),
        new Blob(['a']),
      ]) {
        jestExpect(other).not.toEqual(objectContaining(sample));
        jestExpect(other).toEqual(jestExpect.not.objectContaining(sample));
      }
      jestExpect(sample).not.toEqual(jestExpect.not.objectContaining(sample));
    }
    jestExpect(create(1)).not.toEqual(
      objectContaining(Object.assign(create(1), {path: 'a'})),
    );
  });

  test('`objectContaining` compares own properties of a file or blob exactly', () => {
    const {objectContaining} = jestExpect;

    for (const createBlob of [() => create(1), () => new Blob(['a'])]) {
      const withMeta = (meta: object) => Object.assign(createBlob(), {meta});

      jestExpect(withMeta({id: 1})).toEqual(
        objectContaining(withMeta({id: 1})),
      );
      jestExpect(withMeta({extra: 2, id: 1})).not.toEqual(
        objectContaining(withMeta({id: 1})),
      );
      jestExpect(withMeta({extra: 2, id: 1})).toEqual(
        jestExpect.not.objectContaining(withMeta({id: 1})),
      );
    }
  });

  test('`objectContaining` reads each property once', () => {
    for (const key of ['reads', 'name']) {
      let reads = 0;
      const withProperty = (attributes: PropertyDescriptor) =>
        Object.defineProperty(create(1), key, {
          enumerable: true,
          ...attributes,
        });

      jestExpect(withProperty({get: () => ++reads})).toEqual(
        jestExpect.objectContaining(withProperty({value: 1})),
      );
      jestExpect(reads).toBe(1);
    }
  });

  test('`objectContaining` accepts files without a name, size and type', () => {
    const {objectContaining} = jestExpect;
    const mock = Object.create(File.prototype);

    jestExpect(Object.create(File.prototype)).toEqual(objectContaining(mock));
    jestExpect(create(1)).not.toEqual(objectContaining(mock));
    jestExpect(mock).not.toEqual(objectContaining(create(1)));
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
