/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {type Option, docs, options, usage} from './args';

const MAX_WIDTH = 80;

const wrap = (text: string, width: number) => {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const line = lines.at(-1)!;
    if (line === '') {
      lines[lines.length - 1] = word;
    } else if (line.length + 1 + word.length <= width) {
      lines[lines.length - 1] = `${line} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
};

export default function getHelp(columns = MAX_WIDTH): string {
  const allOptions: Record<string, Option> = {
    help: {alias: 'h', description: 'Show help', type: 'boolean'},
    version: {description: 'Show version number', type: 'boolean'},
    ...options,
  };
  const rows = Object.entries(allOptions).map(
    ([name, {alias, choices, description, type}]) => {
      const short = alias?.length === 1 ? `-${alias}, ` : ' '.repeat(4);
      const long = alias && alias.length > 1 ? `--${alias}, ` : '';
      const values = choices ? choices.join(' | ') : type;
      return [`  ${short}${long}--${name}  `, `${description} [${values}]`];
    },
  );

  const width = Math.min(columns, MAX_WIDTH);
  const indent = Math.max(...rows.map(([names]) => names.length));

  return [
    usage,
    '',
    'Options:',
    ...rows.map(
      ([names, text]) =>
        names.padEnd(indent) +
        wrap(text, width - indent).join(`\n${' '.repeat(indent)}`),
    ),
    '',
    docs,
  ].join('\n');
}
