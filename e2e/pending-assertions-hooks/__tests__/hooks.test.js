/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable jest/valid-expect */

const neverSettles = new Promise(() => {});

describe('afterAll', () => {
  afterAll(() => {
    expect(neverSettles).resolves.toBe('in afterAll');
  });

  test('before the hook', () => {});
});

describe('after an unfinished afterAll', () => {
  test('is not blamed', () => {});
});

describe('beforeAll', () => {
  beforeAll(() => {
    expect(neverSettles).resolves.toBe('in beforeAll');
    expect(Promise.resolve(1)).resolves.toBe(1);
  });

  // An unfinished assertion skips the rest of the setup, like other errors.
  beforeAll(() => {
    throw new Error('ran after a failed hook');
  });

  test('needs the hook', () => {});
});

describe('beforeAll that expects assertions', () => {
  beforeAll(() => {
    expect.hasAssertions();
    expect(neverSettles).resolves.toBe(1);
  });

  test('is not told that there was no assertion', () => {});
});

describe('beforeAll with an assertion that fails later', () => {
  const {promise, reject} = Promise.withResolvers();

  beforeAll(() => {
    expect(promise).resolves.toBe(1);
  });

  afterAll(async () => {
    reject(new Error('failed later'));
    await Promise.resolve();
  });

  test('gets no other message', () => {});
});

describe('beforeAll that throws', () => {
  beforeAll(() => {
    expect(neverSettles).resolves.toBe('before an error');
    throw new Error('hook failed');
  });

  test('gets only that error', () => {});
});

describe('beforeEach', () => {
  const later = ms =>
    new Promise(resolve => {
      setTimeout(resolve, ms, 1);
    });

  beforeEach(() => {
    expect(later(20)).resolves.toBe(1);
  });

  test('can finish it', async () => {
    expect.assertions(1);
    await later(100);
  });
});

const {promise, resolve} = Promise.withResolvers();

describe('afterAll with an async matcher', () => {
  expect.extend({
    async toBeLater(received, expected) {
      await Promise.resolve();
      expect(received).toBe(expected);
      return {message: () => '', pass: true};
    },
  });

  afterAll(() => {
    expect(promise).resolves.toBeLater(1);
  });

  test('before the matcher starts', () => {});
});

describe('after an afterAll with an async matcher', () => {
  test('does not count the assertion of the matcher', async () => {
    expect.assertions(1);
    resolve(1);
    await new Promise(resolve => {
      setImmediate(resolve);
    });
  });
});

describe('beforeAll that sets up a callback', () => {
  const start = Promise.withResolvers();
  let callback;

  beforeAll(() => {
    callback = start.promise.then(() => {
      expect(1).toBe(1);
    });
  });

  test('counts the assertion of the callback', async () => {
    expect.assertions(1);
    start.resolve();
    await callback;
  });
});
