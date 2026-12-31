/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {options} from './args';

// `-ib` is short for `-i -b`. Only options without a value can come before `b`.
const flags = Object.values(options)
  .filter(({type}) => type === 'boolean')
  .flatMap(({alias = []}) => alias)
  .join('');
const BAIL_OPTION = new RegExp(
  `^(?:--bail|-(?<otherFlags>[${flags}]*)b)(?<property>\\.[^=]*)?(?:=(?<value>.*))?$`,
  's',
);
const GROUP_WITH_BAIL = new RegExp(`^-[${flags}]*b`);

const isCount = (value = '') => /^\d+$/.test(value);

/**
 * `--bail` works without a value, so it is a boolean for `yargs`, which reads
 * `--bail=2` as `false` and the `2` in `--bail 2` as a test path pattern. This
 * returns the number, and arguments for `yargs` that don't have it.
 */
export default function takeBailCount(rawArgv: Array<string>): {
  args: Array<string>;
  bail?: number;
  error?: string;
} {
  const args: Array<string> = [];
  let bail: number | undefined;

  for (let i = 0; i < rawArgv.length; i++) {
    const arg = rawArgv[i];
    if (arg === '--') {
      args.push(...rawArgv.slice(i));
      break;
    }

    // `-b2` is short for `-b=2`, and `-b-1` for `-b=-1`.
    const match = BAIL_OPTION.exec(
      arg.replace(/^(-[a-z]*b)(?=\d|[^\w.=])/, '$1='),
    );
    if (!match) {
      if (GROUP_WITH_BAIL.test(arg)) {
        // In `-bi`, `b` has no number, and the last `--bail` counts.
        bail = undefined;
      }
      args.push(arg);
      continue;
    }

    const {property} = match.groups!;
    // `yargs` removes quotes around a value.
    const value = match.groups!.value?.replace(/^(['"])(.*)\1$/s, '$2');

    if (
      property ||
      (value !== undefined && !/^(?:\d+|true|false)$/.test(value))
    ) {
      return {
        args: rawArgv,
        error: `The --bail option must be a number, true or false, but received ${JSON.stringify(property ? arg : value)}.`,
      };
    }

    if (isCount(value)) {
      bail = Number(value);
    } else if (value === undefined && isCount(rawArgv[i + 1])) {
      i++;
      bail = Number(rawArgv[i]);
    } else {
      bail = undefined;
      args.push(arg);
      continue;
    }

    if (match.groups!.otherFlags) {
      args.push(`-${match.groups!.otherFlags}`);
    }
    // With a value, so that `yargs` doesn't use the next argument as one.
    args.push('--bail=true');
  }

  return {args, bail};
}
