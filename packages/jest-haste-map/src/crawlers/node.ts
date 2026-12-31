/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawn} from 'node:child_process';
import * as fs from 'graceful-fs';
import H from '../constants';
import * as fastPath from '../lib/fast_path';
import {VCS_DIRECTORIES} from '../lib/vcsDirectories';
import {walk} from '../lib/walk';
import type {
  CrawlerOptions,
  FileData,
  IgnoreMatcher,
  InternalHasteMap,
} from '../types';

type Result = Array<[/* id */ string, /* mtime */ number, /* size */ number]>;

type Callback = (result: Result) => void;

// Equal to `stats.mtime.getTime()`, which `ChangeQueue` compares against, but
// without creating the `Date`: Node rounds `mtimeMs` to get `mtime`.
function getMtime(stats: fs.Stats): number {
  return Math.round(stats.mtimeMs);
}

// `ignore` rejects every path inside these, and inside `node_modules` unless
// all files are retained, so a crawl can skip them without changing the result.
function directoriesToSkip(retainAllFiles: boolean): Array<string> {
  return retainAllFiles
    ? VCS_DIRECTORIES
    : ['node_modules', ...VCS_DIRECTORIES];
}

function pruneDirectories(names: Array<string>): Array<string> {
  const predicates = names.flatMap((name, index) =>
    index === 0 ? ['-name', name] : ['-o', '-name', name],
  );
  return ['(', ...predicates, ')', '-prune', '-o'];
}

let nativeFindSupport: Promise<boolean> | undefined;

function hasNativeFindSupport(
  forceNodeFilesystemAPI: boolean,
): Promise<boolean> {
  if (forceNodeFilesystemAPI) {
    return Promise.resolve(false);
  }

  nativeFindSupport ??= probeNativeFind();
  return nativeFindSupport;
}

async function probeNativeFind(): Promise<boolean> {
  try {
    return await new Promise(resolve => {
      // Check the find binary supports the predicates and output format we use.
      const args = [
        '.',
        ...pruneDirectories(VCS_DIRECTORIES),
        '-type',
        'f',
        '(',
        '-name',
        '*.ts',
        '-o',
        '-name',
        '*.js',
        ')',
        '-print0',
      ];
      const child = spawn('find', args, {cwd: __dirname, stdio: 'ignore'});
      child.on('error', () => {
        resolve(false);
      });
      child.on('exit', code => {
        resolve(code === 0);
      });
    });
  } catch {
    return false;
  }
}

function find(
  roots: Array<string>,
  extensions: Array<string>,
  ignore: IgnoreMatcher,
  ignoreDirectory: IgnoreMatcher | undefined,
  enableSymlinks: boolean,
  retainAllFiles: boolean,
  callback: Callback,
): void {
  const extensionSet = new Set(extensions);
  const result: Result = [];
  const statCache = new Map<string, fs.Stats>();
  const skipDirectories = new Set(directoriesToSkip(retainAllFiles));
  let remaining = roots.length;

  if (remaining === 0) {
    callback(result);
    return;
  }

  for (const root of roots) {
    walk(
      {
        enableSymlinks,
        exclude: ignore,
        excludeDirectory: ignoreDirectory,
        extensions: extensionSet,
        onEntry: (kind, filePath, stats) => {
          if (kind === 'file') {
            result.push([filePath, getMtime(stats), stats.size]);
          }
        },
        root,
        skipDirectories,
        statCache,
      },
      () => {
        remaining--;
        if (remaining === 0) {
          callback(result);
        }
      },
    );
  }
}

function findNative(
  roots: Array<string>,
  extensions: Array<string>,
  ignore: IgnoreMatcher,
  enableSymlinks: boolean,
  retainAllFiles: boolean,
  callback: Callback,
  onError: (error: Error) => void,
): void {
  const args = [
    ...roots,
    ...pruneDirectories(directoriesToSkip(retainAllFiles)),
  ];
  if (enableSymlinks) {
    args.push('(', '-type', 'f', '-o', '-type', 'l', ')');
  } else {
    args.push('-type', 'f');
  }

  if (extensions.length > 0) {
    args.push('(');
  }
  for (const [index, ext] of extensions.entries()) {
    if (index) {
      args.push('-o');
    }
    args.push('-name', `*.${ext}`);
  }
  if (extensions.length > 0) {
    args.push(')');
  }

  args.push('-print0');
  // An unread stderr pipe blocks find once it fills with error messages.
  const child = spawn('find', args, {stdio: ['ignore', 'pipe', 'ignore']});
  child.on('error', onError);
  if (child.stdout === null) {
    throw new Error(
      'stdout is null - this should never happen. Please open up an issue at https://github.com/jestjs/jest',
    );
  }
  child.stdout.setEncoding('utf8');
  const chunks: Array<string> = [];
  child.stdout.on('data', data => chunks.push(data));

  child.stdout.on('close', () => {
    const lines = chunks
      .join('')
      .split('\0')
      .filter(x => x && !ignore(x));
    const result: Result = [];
    let count = lines.length;
    if (count) {
      for (const path of lines) {
        fs.stat(path, (err, stat) => {
          // Filter out symlinks that describe directories
          if (!err && stat && !stat.isDirectory()) {
            result.push([path, getMtime(stat), stat.size]);
          }
          if (--count === 0) {
            callback(result);
          }
        });
      }
    } else {
      callback([]);
    }
  });
}

export async function nodeCrawl(options: CrawlerOptions): Promise<{
  removedFiles: FileData;
  hasteMap: InternalHasteMap;
}> {
  const {
    data,
    enableSymlinks,
    extensions,
    forceNodeFilesystemAPI,
    ignore,
    ignoreDirectory,
    retainAllFiles,
    rootDir,
    roots,
  } = options;

  const useNativeFind = await hasNativeFindSupport(forceNodeFilesystemAPI);

  return new Promise((resolve, reject) => {
    const callback = (list: Result) => {
      const files = new Map();
      const removedFiles = new Map(data.files);
      for (const fileData of list) {
        const [filePath, mtime, size] = fileData;
        const relativeFilePath = fastPath.relative(rootDir, filePath);
        const existingFile = data.files.get(relativeFilePath);
        if (
          existingFile &&
          existingFile[H.MTIME] === mtime &&
          existingFile[H.SIZE] === size
        ) {
          files.set(relativeFilePath, existingFile);
        } else {
          // See ../constants.js; SHA-1 will always be null and fulfilled later.
          files.set(relativeFilePath, ['', mtime, size, 0, '', null]);
        }
        removedFiles.delete(relativeFilePath);
      }
      data.files = files;

      resolve({
        hasteMap: data,
        removedFiles,
      });
    };

    if (useNativeFind) {
      findNative(
        roots,
        extensions,
        ignore,
        enableSymlinks,
        retainAllFiles,
        callback,
        reject,
      );
    } else {
      find(
        roots,
        extensions,
        ignore,
        ignoreDirectory,
        enableSymlinks,
        retainAllFiles,
        callback,
      );
    }
  });
}
