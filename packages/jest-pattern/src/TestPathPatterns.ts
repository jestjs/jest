/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {replacePathSepForRegex} from 'jest-regex-util';

export class TestPathPatterns {
  constructor(readonly patterns: Array<string>) {}

  /**
   * Return true if there are any patterns.
   */
  isSet(): boolean {
    return this.patterns.length > 0;
  }

  /**
   * Return true if the patterns are valid.
   */
  isValid(): boolean {
    return this.toExecutor({
      // isValid() doesn't require rootDir to be accurate, so just
      // specify a dummy rootDir here
      rootDir: '/',
    }).isValid();
  }

  /**
   * Return a human-friendly version of the pattern regex.
   */
  toPretty(): string {
    return this.patterns.join('|');
  }

  /**
   * Return a TestPathPatternsExecutor that can execute the patterns.
   */
  toExecutor(
    options: TestPathPatternsExecutorOptions,
  ): TestPathPatternsExecutor {
    return new TestPathPatternsExecutor(this, options);
  }

  /** For jest serializers */
  toJSON(): any {
    return {
      patterns: this.patterns,
      type: 'TestPathPatterns',
    };
  }
}

export type TestPathPatternsExecutorOptions = {
  rootDir: string;
};

type Matcher = {isAbsolute: boolean; regex: RegExp};

export class TestPathPatternsExecutor {
  // Built once, since `isMatch` is called for every file in the project.
  #matchers?: Array<Matcher>;

  constructor(
    readonly patterns: TestPathPatterns,
    private readonly options: TestPathPatternsExecutorOptions,
  ) {}

  private toRegex(s: string): RegExp {
    return new RegExp(s, 'i');
  }

  /**
   * Return true if there are any patterns.
   */
  isSet(): boolean {
    return this.patterns.isSet();
  }

  /**
   * Return true if the patterns are valid.
   */
  isValid(): boolean {
    try {
      for (const p of this.patterns.patterns) {
        this.toRegex(p);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Return true if the given ABSOLUTE path matches the patterns.
   *
   * Throws an error if the patterns form an invalid regex (see `validate`).
   */
  isMatch(absPath: string): boolean {
    if (this.patterns.patterns.length === 0) {
      return true;
    }

    const relPath = path.relative(this.options.rootDir || '/', absPath);

    this.#matchers ??= this.patterns.patterns.map(p => this.#createMatcher(p));
    return this.#matchers.some(
      ({isAbsolute, regex}) =>
        (!isAbsolute && regex.test(relPath)) || regex.test(absPath),
    );
  }

  #createMatcher(pattern: string): Matcher {
    // special case: ./foo.spec.js (and .\foo.spec.js on Windows) should
    // match /^foo.spec.js/ after stripping root dir
    let regexStr = pattern.replace(/^\.\//, '^');
    if (path.sep === '\\') {
      regexStr = regexStr.replace(/^\.\\/, '^');
    }

    return {
      isAbsolute: path.isAbsolute(pattern),
      regex: this.toRegex(replacePathSepForRegex(regexStr)),
    };
  }

  /**
   * Return a human-friendly version of the pattern regex.
   */
  toPretty(): string {
    return this.patterns.toPretty();
  }
}
