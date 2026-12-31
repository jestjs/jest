/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import {specialChars} from 'jest-util';
import type Prompt from './lib/Prompt';
import type {ScrollOptions} from './types';

const {CLEAR, CURSOR_HIDE, CURSOR_SHOW} = specialChars;
const ERASE_LINE = '\u001B[2K';
const CURSOR_TO_LINE_START = '\u001B[G';

const usage = (entity: string) =>
  `\n${chalk.bold('Pattern Mode Usage')}\n` +
  ` ${chalk.dim('\u203A Press')} Esc ${chalk.dim('to exit pattern mode.')}\n` +
  ` ${chalk.dim('\u203A Press')} Enter ` +
  `${chalk.dim(`to filter by a ${entity} regex pattern.`)}\n` +
  '\n';

const usageRows = usage('').split('\n').length;

export default abstract class PatternPrompt {
  protected _currentUsageRows: number;

  constructor(
    protected _pipe: NodeJS.WritableStream,
    protected _prompt: Prompt,
    protected _entityName = '',
  ) {
    this._currentUsageRows = usageRows;
  }

  run(
    onSuccess: (value: string) => void,
    onCancel: () => void,
    options?: {header: string},
  ): void {
    this._pipe.write(CURSOR_HIDE);
    this._pipe.write(CLEAR);

    if (typeof options?.header === 'string' && options.header) {
      this._pipe.write(`${options.header}\n`);
      this._currentUsageRows = usageRows + options.header.split('\n').length;
    } else {
      this._currentUsageRows = usageRows;
    }

    this._pipe.write(usage(this._entityName));
    this._pipe.write(CURSOR_SHOW);

    this._prompt.enter(this._onChange.bind(this), onSuccess, onCancel);
  }

  protected _onChange(_pattern: string, _options: ScrollOptions): void {
    this._pipe.write(ERASE_LINE);
    this._pipe.write(CURSOR_TO_LINE_START);
  }
}
