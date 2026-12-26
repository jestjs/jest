/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {TransformClaim, waitForClaimedFile} from '../transformClaim';

jest.mock('graceful-fs', () => {
  const actual =
    jest.requireActual<typeof import('graceful-fs')>('graceful-fs');
  return {
    ...actual,
    closeSync: jest.fn(actual.closeSync),
    rmSync: jest.fn(actual.rmSync),
    writeFileSync: jest.fn(actual.writeFileSync),
  };
});

let directory: string;
let cachePath: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-transform-claim-'));
  cachePath = path.join(directory, 'file');
});

afterEach(() => {
  fs.rmSync(directory, {force: true, recursive: true});
});

const read = () =>
  fs.existsSync(cachePath) ? fs.readFileSync(cachePath, 'utf8') : null;

describe('TransformClaim', () => {
  test('only one worker gets the claim until it is released', () => {
    const claim = TransformClaim.tryCreate(cachePath);

    expect(claim).not.toBeNull();
    expect(TransformClaim.tryCreate(cachePath)).toBeNull();

    claim!.release();
    expect(fs.readdirSync(directory)).toEqual([]);

    const next = TransformClaim.tryCreate(cachePath);
    expect(next).not.toBeNull();
    next!.release();
  });

  test('becomes the cache file when it is written', () => {
    const claim = TransformClaim.tryCreate(cachePath)!;

    claim.writeTo(cachePath, 'code ✓');
    claim.release();

    expect(fs.readdirSync(directory)).toEqual(['file']);
    expect(read()).toBe('code ✓');
  });

  test('is removed when it cannot become the cache file', () => {
    const claim = TransformClaim.tryCreate(cachePath)!;
    fs.mkdirSync(path.join(cachePath, 'child'), {recursive: true});

    expect(() => claim.writeTo(cachePath, 'code')).toThrow(
      expect.objectContaining({syscall: 'rename'}),
    );
    claim.release();

    expect(fs.readdirSync(directory)).toEqual(['file']);
  });

  test('is closed and removed when writing to it fails', () => {
    const claim = TransformClaim.tryCreate(cachePath)!;
    jest.mocked(fs.closeSync).mockClear();
    jest.mocked(fs.writeFileSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('disk full'), {code: 'ENOSPC'});
    });

    expect(() => claim.writeTo(cachePath, 'code')).toThrow('disk full');
    claim.release();

    expect(fs.closeSync).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(directory)).toEqual([]);
  });

  test('reports the original error when the cleanup fails too', () => {
    const claim = TransformClaim.tryCreate(cachePath)!;
    fs.mkdirSync(path.join(cachePath, 'child'), {recursive: true});
    jest.mocked(fs.rmSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('busy'), {code: 'EBUSY'});
    });

    expect(() => claim.writeTo(cachePath, 'code')).toThrow(
      expect.objectContaining({syscall: 'rename'}),
    );
  });

  test('does not throw when it cannot be removed', () => {
    const claim = TransformClaim.tryCreate(cachePath)!;
    jest.mocked(fs.rmSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('busy'), {code: 'EBUSY'});
    });

    expect(() => claim.release()).not.toThrow();
  });

  test('is not available when the directory is missing', () => {
    expect(
      TransformClaim.tryCreate(path.join(directory, 'missing', 'file')),
    ).toBeNull();
  });
});

describe('waitForClaimedFile', () => {
  test('returns what is there once nobody holds the claim', () => {
    expect(waitForClaimedFile(cachePath, read)).toBeNull();

    TransformClaim.tryCreate(cachePath)!.writeTo(cachePath, 'code');
    expect(waitForClaimedFile(cachePath, read)).toBe('code');
  });

  test('stops waiting for a claim that is never released', () => {
    const claim = TransformClaim.tryCreate(cachePath)!;
    const readCache = jest.fn(read);

    expect(waitForClaimedFile(cachePath, readCache)).toBeNull();
    expect(readCache).not.toHaveBeenCalled();

    claim.release();
  });
});
