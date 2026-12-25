/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {type TraceMap, originalPositionFor} from '@jridgewell/trace-mapping';
import {
  type MappedPosition,
  SourceMapCache,
  mapSourcePosition,
} from './SourceMapCache';
import {getNodeCallSite} from './nodeCallSite';
import {nodeFileReader} from './nodeFileReader';
import type {CallSite, SourceMapRegistry} from './types';

export interface SourceMapSupportInstallOptions {
  /** Turns off the once-per-map warning about maps that cannot be parsed. */
  suppressWarnings?: boolean;
}

function mapCallSite(callSite: CallSite, tracer: TraceMap): CallSite {
  // The needle is zero-based while V8 counts columns from one, so looking up
  // V8's number directly finds the segment one column to the right.
  const column = callSite.columnNumber - 1;
  const line = callSite.lineNumber;

  // The tracer throws on out-of-range needles.
  if (line < 1 || column < 0) {
    return callSite;
  }

  const position = originalPositionFor(tracer, {column, line});

  if (position.line == null) {
    return callSite;
  }

  return {
    ...callSite,
    columnNumber: position.column + 1,
    lineNumber: position.line,
  };
}

// V8 treats an empty name as no name at all. Every fallback below has to keep
// doing the same, which is why none of them can become `??`.
function isPresent(value: string | null | undefined): value is string {
  return value != null && value !== '';
}

function orAnonymous(value: string | null | undefined): string {
  return isPresent(value) ? value : '<anonymous>';
}

function frameToString(frame: NodeJS.CallSite): string {
  return (frame as unknown as {toString(): string}).toString();
}

// A frame as `callSiteToString` reads it: V8's own answers, apart from the
// position or the eval origin that a source map moved.
class MappedCallSite {
  private readonly frame: NodeJS.CallSite;
  private readonly position: MappedPosition | null;
  private readonly evalOrigin: string | null;

  constructor(
    frame: NodeJS.CallSite,
    position: MappedPosition | null,
    evalOrigin: string | null,
  ) {
    this.frame = frame;
    this.position = position;
    this.evalOrigin = evalOrigin;
  }

  isNative(): boolean {
    return this.frame.isNative();
  }

  isEval(): boolean {
    return this.frame.isEval();
  }

  isConstructor(): boolean {
    return this.frame.isConstructor();
  }

  isToplevel(): boolean {
    return this.frame.isToplevel();
  }

  getTypeName(): string | null {
    return this.frame.getTypeName();
  }

  getMethodName(): string | null {
    return this.frame.getMethodName();
  }

  getEvalOrigin(): string | undefined {
    return this.evalOrigin ?? this.frame.getEvalOrigin();
  }

  getScriptNameOrSourceURL(): string | null {
    return this.position == null
      ? this.frame.getScriptNameOrSourceURL()
      : this.position.source;
  }

  getLineNumber(): number | null {
    return this.position == null
      ? this.frame.getLineNumber()
      : this.position.line;
  }

  getColumnNumber(): number | null {
    if (this.position == null) {
      return this.frame.getColumnNumber();
    }

    return this.position.column == null ? null : this.position.column + 1;
  }

  // Deliberately the name at the frame's *own* mapped position, which is the
  // identifier being called there rather than the enclosing function. It
  // annotates each frame with the call on that line — `at Object.toBeTruthy
  // (assertionCount.test.js:12:17)` — which is what makes a failing
  // assertion's stack readable. Taking the caller's position instead would be
  // the spec-correct reading and would collapse these to `Object.<anonymous>`.
  getFunctionName(): string | null {
    return isPresent(this.position?.name)
      ? this.position.name
      : this.frame.getFunctionName();
  }
}

// Copied almost verbatim from the V8 source, by way of `source-map-support`.
// Every non-native frame is rendered through this rather than through V8's own
// `CallSite#toString`, so it decides the exact shape of every stack frame Jest
// prints.
function callSiteToString(callSite: MappedCallSite): string {
  let fileLocation = '';

  if (callSite.isNative()) {
    fileLocation = 'native';
  } else {
    const fileName = callSite.getScriptNameOrSourceURL();

    if (!isPresent(fileName) && callSite.isEval()) {
      fileLocation = `${callSite.getEvalOrigin() ?? ''}, `;
    }

    // Source code does not originate from a file and is not native, but we can
    // still get the source position inside the source string, e.g. in an eval
    // string.
    fileLocation += orAnonymous(fileName);

    const lineNumber = callSite.getLineNumber();

    if (lineNumber != null) {
      fileLocation += `:${lineNumber}`;

      const columnNumber = callSite.getColumnNumber();

      if (columnNumber != null && columnNumber !== 0) {
        fileLocation += `:${columnNumber}`;
      }
    }
  }

  let line = '';
  const functionName = callSite.getFunctionName();
  const isConstructor = callSite.isConstructor();
  const isMethodCall = !(isConstructor || callSite.isToplevel());

  if (isMethodCall) {
    const typeName = callSite.getTypeName();
    const methodName = callSite.getMethodName();

    if (isPresent(functionName)) {
      if (isPresent(typeName) && !functionName.startsWith(typeName)) {
        line += `${typeName}.`;
      }

      line += functionName;

      if (
        functionName !== methodName &&
        isPresent(methodName) &&
        !functionName.endsWith(`.${methodName}`)
      ) {
        line += ` [as ${methodName}]`;
      }
    } else {
      line += `${String(typeName)}.${orAnonymous(methodName)}`;
    }
  } else if (isConstructor) {
    line += `new ${orAnonymous(functionName)}`;
  } else if (isPresent(functionName)) {
    line += functionName;
  } else {
    return fileLocation;
  }

  return `${line} (${fileLocation})`;
}

function mapEvalOrigin(cache: SourceMapCache, origin: string): string {
  // Most eval() calls are in this format
  const topLevel = /^eval at ([^(]+) \((.+):(\d+):(\d+)\)$/.exec(origin);

  if (topLevel) {
    const position = mapSourcePosition(cache, {
      column: Number(topLevel[4]) - 1,
      line: Number(topLevel[3]),
      source: topLevel[2],
    });

    return `eval at ${topLevel[1]} (${position.source}:${position.line}:${
      (position.column ?? 0) + 1
    })`;
  }

  // Parse nested eval() calls using recursion
  const nested = /^eval at ([^(]+) \((.+)\)$/.exec(origin);

  if (nested) {
    return `eval at ${nested[1]} (${mapEvalOrigin(cache, nested[2])})`;
  }

  // Make sure we still return useful information if we didn't find anything
  return origin;
}

function formatFrame(cache: SourceMapCache, frame: NodeJS.CallSite): string {
  if (frame.isNative()) {
    return frameToString(frame);
  }

  // Most call sites will return the source file from `getFileName()`, but code
  // passed to eval() ending in "//# sourceURL=..." will return the source file
  // from `getScriptNameOrSourceURL()` instead.
  const fileName = frame.getFileName();
  const source = isPresent(fileName)
    ? fileName
    : frame.getScriptNameOrSourceURL();

  if (isPresent(source)) {
    const column = frame.getColumnNumber();
    const position = mapSourcePosition(cache, {
      column: column == null ? null : column - 1,
      line: frame.getLineNumber(),
      source,
    });

    return callSiteToString(new MappedCallSite(frame, position, null));
  }

  // Code called using eval() needs special handling
  const origin = frame.isEval() ? frame.getEvalOrigin() : undefined;

  if (isPresent(origin)) {
    return callSiteToString(
      new MappedCallSite(frame, null, mapEvalOrigin(cache, origin)),
    );
  }

  // If we get here then we were unable to change the source position
  return frameToString(frame);
}

export class SourceMapSupport {
  // Holding this keeps the current test file's registry reachable after its
  // environment is gone, which is what lets a stray timer's stack still map.
  // The next `install` drops it, so it is one file's worth of path strings at a
  // time rather than an accumulating set.
  private activeCache: SourceMapCache | null = null;
  private nullCache: SourceMapCache | null = null;
  // Keyed weakly, so a registry nothing else holds takes its cache with it.
  private readonly cachesByRegistry = new WeakMap<
    SourceMapRegistry,
    SourceMapCache
  >();
  private suppressWarnings = false;
  private readonly reportedMapPaths = new Set<string>();
  // V8 calls the formatter unbound, and `install` compares it by identity, so
  // the bound copy has to be the same object every time.
  private readonly boundFormatStackTrace: (
    error: Error,
    stack: Array<NodeJS.CallSite>,
  ) => string;

  constructor() {
    this.boundFormatStackTrace = this.formatStackTrace.bind(this);
  }

  /**
   * Replaces `Error.prepareStackTrace` in the current realm, so `error.stack`
   * renders frames against the original sources.
   *
   * Stays installed for the lifetime of the worker — each call swaps in its
   * own cache. There is deliberately no `uninstall`: restoring V8's formatter
   * at teardown would leave an error thrown after the environment is torn
   * down pointing into the transformed file. Holding the cache does not
   * retain the environment: it only ever references path strings and parsed
   * source maps.
   */
  install(
    sourceMaps?: SourceMapRegistry | null,
    options: SourceMapSupportInstallOptions = {},
  ): void {
    this.suppressWarnings = options.suppressWarnings === true;

    const cache = this.cacheFor(sourceMaps);

    // The registry going out of service is the last chance to remember where
    // each file's map lives — a stray timer from the file it served can still
    // throw, and a file no formatted stack mentioned was never recorded.
    if (this.activeCache != null && this.activeCache !== cache) {
      this.activeCache.rememberAll();
    }

    this.activeCache = cache;

    if (Error.prepareStackTrace !== this.boundFormatStackTrace) {
      Error.prepareStackTrace = this.boundFormatStackTrace;
    }
  }

  /** One remapped `CallSite`, `level` frames above the caller. */
  getCallsite(level: number, sourceMaps?: SourceMapRegistry | null): CallSite {
    const callSite = getNodeCallSite(level + 1);
    const sourceMap = this.cacheFor(sourceMaps).get(callSite.scriptName);

    return sourceMap == null ? callSite : mapCallSite(callSite, sourceMap);
  }

  // One cache per registry, so repeated lookups in a test file reuse it.
  private cacheFor(
    sourceMaps: SourceMapRegistry | null | undefined,
  ): SourceMapCache {
    if (sourceMaps == null) {
      this.nullCache ??= new SourceMapCache(
        null,
        nodeFileReader,
        (mapPath, generatedPath) =>
          this.reportUnparsable(mapPath, generatedPath),
      );

      return this.nullCache;
    }

    let cache = this.cachesByRegistry.get(sourceMaps);

    if (cache == null) {
      cache = new SourceMapCache(
        sourceMaps,
        nodeFileReader,
        (mapPath, generatedPath) =>
          this.reportUnparsable(mapPath, generatedPath),
      );
      this.cachesByRegistry.set(sourceMaps, cache);
    }

    return cache;
  }

  // A broken map silently leaves frames at their generated positions, which
  // reads as "source maps do not work". Say so, once per map.
  private reportUnparsable(mapPath: string, generatedPath: string): void {
    if (this.suppressWarnings || this.reportedMapPaths.has(mapPath)) {
      return;
    }

    this.reportedMapPaths.add(mapPath);

    const location =
      mapPath === generatedPath
        ? 'the inline source map'
        : `the source map at ${mapPath}`;

    console.warn(
      `Failed to parse ${location} for ${generatedPath}; its stack frames stay untranslated.`,
    );
  }

  private formatStackTrace(
    error: Error,
    stack: Array<NodeJS.CallSite>,
  ): string {
    const name = isPresent(error.name) ? error.name : 'Error';
    const message = error.message ?? '';
    const errorString = `${name}: ${message}`;
    const cache = this.activeCache;

    if (cache == null) {
      return (
        errorString +
        stack.map(frame => `\n    at ${frameToString(frame)}`).join('')
      );
    }

    return (
      errorString +
      stack.map(frame => `\n    at ${formatFrame(cache, frame)}`).join('')
    );
  }
}
