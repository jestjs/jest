/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-environment jsdom
 */

/// <reference lib="dom" />

import {plugins} from '../';
import setPrettyPrint from './setPrettyPrint';

const {BlobAndFile} = plugins;

setPrettyPrint([BlobAndFile]);

describe('BlobAndFile plugin', () => {
  it('prints the name, size and type of a file', () => {
    expect(new File(['a'], 'a.png', {type: 'image/png'})).toPrettyPrintTo(
      'File {\n  "name": "a.png",\n  "size": 1,\n  "type": "image/png",\n}',
    );
  });

  it('prints the size and type of a blob', () => {
    expect(new Blob(['a'], {type: 'text/plain'})).toPrettyPrintTo(
      'Blob {\n  "size": 1,\n  "type": "text/plain",\n}',
    );
  });

  it('keeps the constructor name with the min option', () => {
    expect([new Blob(['a'])]).toPrettyPrintTo(
      '[Blob {"size": 1, "type": ""}]',
      {min: true},
    );
  });

  it('prints properties that were added to a file', () => {
    const file = Object.assign(new File(['a'], 'a.png'), {path: 'x/a.png'});

    expect(file).toPrettyPrintTo(
      'File {"name": "a.png", "path": "x/a.png", "size": 1, "type": ""}',
      {min: true},
    );
  });

  it('does not print symbols', () => {
    const file = Object.assign(new File(['a'], 'a.png'), {
      [Symbol('state')]: {lastModified: 1},
    });

    expect(file).toPrettyPrintTo(
      'File {"name": "a.png", "size": 1, "type": ""}',
      {
        min: true,
      },
    );
  });

  it('prints the constructor name of a subclass', () => {
    class Upload extends File {}

    expect(new Upload(['a'], 'a.png')).toPrettyPrintTo(
      'Upload {"name": "a.png", "size": 1, "type": ""}',
      {min: true},
    );
  });

  it('prints a circular reference', () => {
    const blob: Blob & {self?: Blob} = new Blob(['a']);
    blob.self = blob;

    expect(blob).toPrettyPrintTo(
      'Blob {"self": [Circular], "size": 1, "type": ""}',
      {min: true},
    );
  });

  it('prints only the constructor name beyond maxDepth', () => {
    expect({file: new File(['a'], 'a.png')}).toPrettyPrintTo(
      'Object {\n  "file": [File],\n}',
      {maxDepth: 1},
    );
  });

  it('does not throw for an object whose getters are unusable', () => {
    expect(Object.create(File.prototype)).toPrettyPrintTo('File {}');
  });
});
