/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {releaseClaim, tryClaim, waitForClaimedFile} from '../transformClaim';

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

test('only one worker gets the claim until it is released', () => {
  expect(tryClaim(cachePath)).toBe(true);
  expect(tryClaim(cachePath)).toBe(false);

  releaseClaim(cachePath);
  expect(fs.readdirSync(directory)).toEqual([]);

  expect(tryClaim(cachePath)).toBe(true);
});

test('there is no claim when the directory is missing', () => {
  expect(tryClaim(path.join(directory, 'missing', 'file'))).toBe(false);
});

test('releasing a claim does not throw when it is gone or cannot be removed', () => {
  expect(() => releaseClaim(cachePath)).not.toThrow();

  // Without `recursive`, `rmSync` refuses to remove a directory.
  fs.mkdirSync(`${cachePath}.claim`);
  expect(() => releaseClaim(cachePath)).not.toThrow();
});

describe('waitForClaimedFile', () => {
  test('returns what is there once nobody holds the claim', () => {
    expect(waitForClaimedFile(cachePath, read)).toBeNull();

    fs.writeFileSync(cachePath, 'code');
    expect(waitForClaimedFile(cachePath, read)).toBe('code');
  });

  test('stops waiting for a claim that is never released', () => {
    tryClaim(cachePath);
    const readCache = jest.fn(read);

    expect(waitForClaimedFile(cachePath, readCache)).toBeNull();
    expect(readCache).not.toHaveBeenCalled();
  });

  test('stops waiting while a test mocks the clock', () => {
    tryClaim(cachePath);
    const spy = jest
      .spyOn(performance, 'now')
      // Throws in the end, so that a regression fails instead of hanging.
      .mockImplementation(() => {
        if (spy.mock.calls.length > 1000) {
          throw new Error('The mocked clock was used');
        }
        return 0;
      });
    try {
      expect(waitForClaimedFile(cachePath, read)).toBeNull();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
