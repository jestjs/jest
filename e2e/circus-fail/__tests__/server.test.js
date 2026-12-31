/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {createServer, get} = require('node:http');
const {fail} = require('@jest/globals');

const started = Promise.withResolvers();
const release = Promise.withResolvers();
let server;

beforeAll(done => {
  server = createServer((req, res) => {
    fail(req.url);
    res.end();
  });
  server.listen(0, '127.0.0.1', done);
});

afterAll(done => {
  server.close(done);
});

function request(path) {
  return new Promise((resolve, reject) => {
    const {port} = server.address();
    get({agent: false, host: '127.0.0.1', path, port}, res => {
      res.on('end', resolve);
      res.resume();
    }).on('error', reject);
  });
}

test.concurrent('client', async () => {
  await started.promise;
  try {
    await request('/overlap');
  } finally {
    release.resolve();
  }
  await request('/after');
});

test.concurrent('sibling', async () => {
  started.resolve();
  await release.promise;
});
