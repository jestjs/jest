/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

/* global document */

import {expect} from '@jest/globals';

describe('toEqual', () => {
  describe('duck type', () => {
    // https://github.com/jestjs/jest/issues/7786

    const createElement = (name: string, ...childNodes: Array<unknown>) => ({
      childNodes,
      nodeType: 1,
      tagName: name.toUpperCase(),
    });

    const createTextNode = (data: unknown) => ({
      data,
      nodeType: 3,
    });

    const createDocumentFragment = (...children: Array<unknown>) => ({
      children,
      nodeType: 11,
    });

    describe('Text', () => {
      test('isNot false', () => {
        const data = 'deep equal';

        const a = createTextNode(data);
        const b = createTextNode(data);

        expect(a).toEqual(b);
        expect(b).toEqual(a);
      });

      test('isNot true', () => {
        const a = createTextNode('not deep equal a');
        const b = createTextNode('not deep equal b');

        expect(a).not.toEqual(b);
        expect(b).not.toEqual(a);
      });
    });

    describe('Element', () => {
      test('isNot false', () => {
        const name = 'span';
        const data = 'deep equal';

        const a = createElement(name, createTextNode(data));
        const b = createElement(name, createTextNode(data));

        expect(a).toEqual(b);
        expect(b).toEqual(a);
      });

      test('isNot true', () => {
        const data = 'not deep equal';

        const a = createElement('strong', createTextNode(data));
        const b = createElement('span', createTextNode(data));

        expect(a).not.toEqual(b);
        expect(b).not.toEqual(a);
      });
    });

    describe('Fragment', () => {
      test('isNot false', () => {
        const name1 = 'strong';
        const name2 = 'span';
        const data1 = 'deep';
        const data2 = 'equal';

        const a = createDocumentFragment(
          createElement(name1, createTextNode(data1)),
          createElement(name2, createTextNode(data2)),
        );
        const b = createDocumentFragment(
          createElement(name1, createTextNode(data1)),
          createElement(name2, createTextNode(data2)),
        );

        expect(a).toEqual(b);
        expect(b).toEqual(a);
      });

      test('isNot true', () => {
        const name = 'span';
        const data1 = 'not';
        const data2 = 'deep equal';

        const a = createDocumentFragment(
          createElement('strong', createTextNode(data1)),
          createElement(name, createTextNode(data2)),
        );
        const b = createDocumentFragment(
          createElement(name, createTextNode(data1)),
          createElement(name, createTextNode(data2)),
        );

        expect(a).not.toEqual(b);
        expect(b).not.toEqual(a);
      });
    });
  });

  describe('document', () => {
    describe('createTextNode', () => {
      test('isNot false', () => {
        const data = 'deep equal';

        const a = document.createTextNode(data);
        const b = document.createTextNode(data);

        expect(a).toEqual(b);
        expect(b).toEqual(a);
      });

      test('isNot true', () => {
        const a = document.createTextNode('not deep equal a');
        const b = document.createTextNode('not deep equal b');

        expect(a).not.toEqual(b);
        expect(b).not.toEqual(a);
      });
    });

    describe('createElement', () => {
      test('isNot false', () => {
        const name = 'span';
        const data = 'deep equal';

        const a = document.createElement(name);
        const b = document.createElement(name);
        a.append(document.createTextNode(data));
        b.append(document.createTextNode(data));

        expect(a).toEqual(b);
        expect(b).toEqual(a);
      });

      test('isNot true', () => {
        const data = 'not deep equal';

        const a = document.createElement('strong');
        const b = document.createElement('span');
        a.append(document.createTextNode(data));
        b.append(document.createTextNode(data));

        expect(a).not.toEqual(b);
        expect(b).not.toEqual(a);
      });
    });

    describe('createDocumentFragment', () => {
      test('isNot false', () => {
        const name1 = 'strong';
        const name2 = 'span';
        const data1 = 'deep';
        const data2 = 'equal';

        const aSpan1 = document.createElement(name1);
        const bSpan1 = document.createElement(name1);
        aSpan1.append(document.createTextNode(data1));
        bSpan1.append(document.createTextNode(data1));

        const aSpan2 = document.createElement(name2);
        const bSpan2 = document.createElement(name2);
        aSpan2.append(document.createTextNode(data2));
        bSpan2.append(document.createTextNode(data2));

        const a = document.createDocumentFragment();
        const b = document.createDocumentFragment();
        a.append(aSpan1);
        a.append(aSpan2);
        b.append(bSpan1);
        b.append(bSpan2);

        expect(a).toEqual(b);
        expect(b).toEqual(a);
      });

      test('isNot true', () => {
        const name = 'span';
        const data1 = 'not';
        const data2 = 'deep equal';

        const aSpan1 = document.createElement('strong');
        const bSpan1 = document.createElement(name);
        aSpan1.append(document.createTextNode(data1));
        bSpan1.append(document.createTextNode(data1));

        const aSpan2 = document.createElement(name);
        const bSpan2 = document.createElement(name);
        aSpan2.append(document.createTextNode(data2));
        bSpan2.append(document.createTextNode(data2));

        const a = document.createDocumentFragment();
        const b = document.createDocumentFragment();
        a.append(aSpan1);
        a.append(aSpan2);
        b.append(bSpan1);
        b.append(bSpan2);

        expect(a).not.toEqual(b);
        expect(b).not.toEqual(a);
      });
    });
  });

  describe('Blob and File', () => {
    const createFile = (content: string, name: string, type: string) =>
      new File([content], name, {type});

    const createFileWithPath = (path: string) =>
      Object.assign(createFile('a', 'a.png', 'image/png'), {path});

    it.each([
      ['Blob', new Blob(['a'])],
      ['File', new File(['a'], 'a.txt')],
    ] as const)(
      'does not equate a %s with an object that only inherits its prototype',
      (_, value) => {
        const mock = Object.create(Object.getPrototypeOf(value));

        expect(mock).not.toEqual(value);
        expect(value).not.toEqual(mock);
        expect(mock).not.toStrictEqual(value);
      },
    );

    it('does not match a file against a prototype-only mock', () => {
      const file = new File(['a'], 'a.txt');
      const mock = Object.create(File.prototype);

      expect(mock).toMatchObject(mock);
      expect(file).not.toMatchObject(mock);
      expect(mock).not.toMatchObject(file);
      expect(mock).not.toMatchObject({name: 'a.txt'});
    });

    it('reports a matcher failure when comparing a file to a mock', () => {
      const file = new File([], 'a.txt');
      const mock = Object.create(File.prototype);

      expect(() => expect(file).toEqual(mock)).toThrow('toEqual');
      expect(() => expect(mock).toMatchObject(file)).toThrow('toMatchObject');
    });

    it('reports a mismatch when only the file name is unreadable', () => {
      const mock = Object.create(File.prototype, {
        size: {value: 0},
        type: {value: ''},
      });

      expect(() => expect(new File([], 'a.txt')).toEqual(mock)).toThrow(
        'toEqual',
      );
    });

    it('can show a diff against a plain object with file metadata', () => {
      const mock = Object.create(File.prototype);
      expect(() => expect({name: 'a.txt'}).toMatchObject(mock)).toThrow(
        'toMatchObject',
      );
    });

    it('propagates a TypeError from an overridden getter', () => {
      class CustomFile extends File {
        override get size(): number {
          throw new TypeError('cannot read size');
        }
      }

      expect(() =>
        expect(new CustomFile([], 'a.txt')).not.toEqual(new File([], 'a.txt')),
      ).toThrow('cannot read size');
    });

    it('still reports errors from user-defined getters', () => {
      const object = {
        get name() {
          throw new TypeError('cannot read name');
        },
      };

      expect(() => expect({}).not.toMatchObject(object)).toThrow(
        'cannot read name',
      );
      expect(() =>
        expect(new File([], 'a.txt')).not.toMatchObject(object),
      ).toThrow('cannot read name');
    });

    it('matches blobs with the same size and type', () => {
      expect(new Blob(['a'], {type: 'text/plain'})).toEqual(
        new Blob(['a'], {type: 'text/plain'}),
      );
    });

    it('does not match blobs with a different size or type', () => {
      const blob = new Blob(['a'], {type: 'text/plain'});

      expect(blob).not.toEqual(new Blob(['bbbb'], {type: 'text/plain'}));
      expect(blob).not.toEqual(new Blob(['a'], {type: 'image/png'}));
    });

    it('matches files with the same name, size and type', () => {
      expect(createFile('a', 'a.png', 'image/png')).toEqual(
        createFile('a', 'a.png', 'image/png'),
      );
    });

    it('does not match files with a different name, size or type', () => {
      const file = createFile('a', 'a.png', 'image/png');

      expect(file).not.toEqual(createFile('a', 'b.png', 'image/png'));
      expect(file).not.toEqual(createFile('bbbb', 'a.png', 'image/png'));
      expect(file).not.toEqual(createFile('a', 'a.png', 'text/plain'));
    });

    it('does not match different files nested in objects and arrays', () => {
      const a = createFile('a', 'a.png', 'image/png');
      const b = createFile('a', 'b.png', 'image/png');

      expect({files: [a]}).not.toEqual({files: [b]});
    });

    it('compares properties that were added to a blob', () => {
      const createBlobWithPath = (path: string) =>
        Object.assign(new Blob(['a'], {type: 'text/plain'}), {path});

      expect(createBlobWithPath('x')).toEqual(createBlobWithPath('x'));
      expect(createBlobWithPath('x')).not.toEqual(createBlobWithPath('y'));
    });

    it('compares properties that were added to a file', () => {
      expect(createFileWithPath('x/a.png')).toEqual(
        createFileWithPath('x/a.png'),
      );
      expect(createFileWithPath('x/a.png')).not.toEqual(
        createFileWithPath('y/a.png'),
      );
    });
  });
});
