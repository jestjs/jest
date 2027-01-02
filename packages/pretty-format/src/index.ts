/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  printIteratorEntries,
  printIteratorValues,
  printListItems,
  printObjectProperties,
} from './collections';
import AsymmetricMatcher from './plugins/AsymmetricMatcher';
import BlobAndFile from './plugins/BlobAndFile';
import DOMCollection from './plugins/DOMCollection';
import DOMElement from './plugins/DOMElement';
import Immutable from './plugins/Immutable';
import ReactElement from './plugins/ReactElement';
import ReactTestComponent from './plugins/ReactTestComponent';
import type {
  Colors,
  Config,
  NewPlugin,
  Options,
  OptionsReceived,
  Plugin,
  Plugins,
  Refs,
  Theme,
} from './types';

export type {
  Colors,
  CompareKeys,
  Config,
  Options,
  OptionsReceived,
  OldPlugin,
  NewPlugin,
  Plugin,
  Plugins,
  PrettyFormatOptions,
  Printer,
  Refs,
  Theme,
} from './types';

const toString = Object.prototype.toString;
const dateGetTime = Date.prototype.getTime;
const toISOString = Date.prototype.toISOString;
const errorToString = Error.prototype.toString;
const regExpToString = RegExp.prototype.toString;
const bigIntValueOf = BigInt.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;

/**
 * Explicitly comparing typeof constructor to function avoids undefined as name
 * when mock identity-obj-proxy returns the key as the value for any key.
 */
const getConstructorName = (val: new (...args: Array<any>) => unknown) =>
  (typeof val.constructor === 'function' && val.constructor.name) || 'Object';

/* global window */
// Read once per `format` call: a test can define `window` after this module
// loads, and globals are slow to read if the global object is contextified.
let globalWindow: unknown;

const readGlobalWindow = () =>
  // eslint-disable-next-line unicorn/prefer-global-this
  typeof window === 'undefined' ? undefined : window;

const SYMBOL_REGEXP = /^Symbol\((.*)\)[^\n\r)\u2028\u2029]*$/;
const NEWLINE_REGEXP = /\n/g;

class PrettyFormatPluginError extends Error {
  constructor(message: string, stack: string) {
    super(message);
    this.stack = stack;
    this.name = this.constructor.name;
  }
}

const ARRAY_TYPES = new Set([
  '[object Array]',
  '[object ArrayBuffer]',
  '[object BigInt64Array]',
  '[object BigUint64Array]',
  '[object DataView]',
  '[object Float16Array]',
  '[object Float32Array]',
  '[object Float64Array]',
  '[object Int8Array]',
  '[object Int16Array]',
  '[object Int32Array]',
  '[object SharedArrayBuffer]',
  '[object Uint8Array]',
  '[object Uint8ClampedArray]',
  '[object Uint16Array]',
  '[object Uint32Array]',
]);

function isToStringedArrayType(toStringed: string): boolean {
  return ARRAY_TYPES.has(toStringed);
}

function getListItems(val: any, toStringed: string): ArrayLike<unknown> {
  try {
    if (
      toStringed === '[object ArrayBuffer]' ||
      toStringed === '[object SharedArrayBuffer]'
    ) {
      return new Int8Array(val);
    }
    if (toStringed === '[object DataView]' && ArrayBuffer.isView(val)) {
      return new Int8Array(val.buffer, val.byteOffset, val.byteLength);
    }
  } catch {
    // The bytes of a detached or out-of-bounds buffer cannot be read.
  }
  return val;
}

function printNumber(val: number): string {
  return Object.is(val, -0) ? '-0' : String(val);
}

function printBigInt(val: bigint): string {
  return `${val}n`;
}

function printString(val: string, escapeString: boolean): string {
  if (escapeString && (val.includes('"') || val.includes('\\'))) {
    return `"${val.replaceAll(/"|\\/g, '\\$&')}"`;
  }
  return `"${val}"`;
}

/**
 * A plain object with a matching `Symbol.toStringTag` reaches the wrapper branches
 * without being a wrapper, and the intrinsic `valueOf` throws on it.
 */
function printBoxedPrimitive<T>(
  val: unknown,
  valueOf: (this: unknown) => T,
  print: (primitive: T) => string,
): string | null {
  let primitive: T;
  try {
    primitive = valueOf.call(val);
  } catch {
    return null;
  }
  return print(primitive);
}

function printFunction(val: Function, printFunctionName: boolean): string {
  if (!printFunctionName) {
    return '[Function]';
  }
  return `[Function ${val.name || 'anonymous'}]`;
}

function printSymbol(val: symbol): string {
  return String(val).replace(SYMBOL_REGEXP, 'Symbol($1)');
}

function printError(val: Error): string {
  return `[${errorToString.call(val)}]`;
}

/**
 * The first port of call for printing an object, handles most of the
 * data-types in JS.
 */
function printBasicValue(
  val: any,
  printFunctionName: boolean,
  escapeRegex: boolean,
  escapeString: boolean,
): string | null {
  if (val === true || val === false) {
    return `${val}`;
  }
  if (val === undefined) {
    return 'undefined';
  }
  if (val === null) {
    return 'null';
  }

  const typeOf = typeof val;

  if (typeOf === 'number') {
    return printNumber(val);
  }
  if (typeOf === 'bigint') {
    return printBigInt(val);
  }
  if (typeOf === 'string') {
    return printString(val, escapeString);
  }
  if (typeOf === 'function') {
    return printFunction(val, printFunctionName);
  }
  if (typeOf === 'symbol') {
    return printSymbol(val);
  }

  const toStringed = toString.call(val);

  if (toStringed === '[object Promise]') {
    return 'Promise {}';
  }
  if (toStringed === '[object WeakMap]') {
    return 'WeakMap {}';
  }
  if (toStringed === '[object WeakSet]') {
    return 'WeakSet {}';
  }
  if (
    toStringed === '[object Function]' ||
    toStringed === '[object GeneratorFunction]'
  ) {
    return printFunction(val, printFunctionName);
  }
  if (toStringed === '[object Symbol]') {
    return printBoxedPrimitive(
      val,
      symbolValueOf,
      primitive => `[Symbol: ${printSymbol(primitive)}]`,
    );
  }
  if (toStringed === '[object Number]') {
    return printBoxedPrimitive(
      val,
      numberValueOf,
      primitive => `[Number: ${printNumber(primitive)}]`,
    );
  }
  if (toStringed === '[object BigInt]') {
    return printBoxedPrimitive(
      val,
      bigIntValueOf,
      primitive => `[BigInt: ${printBigInt(primitive)}]`,
    );
  }
  if (toStringed === '[object Boolean]') {
    return printBoxedPrimitive(
      val,
      booleanValueOf,
      primitive => `[Boolean: ${primitive}]`,
    );
  }
  if (toStringed === '[object String]') {
    return printBoxedPrimitive(
      val,
      stringValueOf,
      primitive => `[String: ${printString(primitive, escapeString)}]`,
    );
  }
  if (toStringed === '[object Date]') {
    return printBoxedPrimitive(val, dateGetTime, time =>
      Number.isNaN(time) ? 'Date { NaN }' : toISOString.call(val),
    );
  }
  if (toStringed === '[object Error]') {
    return printError(val);
  }
  if (toStringed === '[object RegExp]') {
    if (escapeRegex) {
      // https://github.com/benjamingr/RegExp.escape/blob/main/polyfill.js
      return regExpToString.call(val).replaceAll(/[$()*+.?[\\\]^{|}]/g, '\\$&');
    }
    return regExpToString.call(val);
  }

  if (val instanceof Error) {
    return printError(val);
  }

  return null;
}

/**
 * Gets the entries of objects such as `Headers` and `URLSearchParams`. They
 * keep them in private fields, so they would print as empty otherwise.
 *
 * Only if all of them are strings or files, as in these classes.
 *
 * Web IDL gives every class that holds key-value pairs a name, the same function
 * for `entries` and `Symbol.iterator`, and an iterator named after the class:
 * https://webidl.spec.whatwg.org/#js-iterator
 * Any other iterator isn't read, because that could change the object. The name
 * comes from the prototype with `entries`, since a subclass can have its own.
 */
function getPairs(
  val: any,
  toStringed: string,
  hitMaxDepth: boolean,
  maxWidth: number,
): Array<[string, unknown]> | undefined {
  if (toStringed === '[object Object]') {
    return undefined;
  }
  try {
    const {entries} = val;
    if (entries === undefined || entries !== val[Symbol.iterator]) {
      return undefined;
    }
    let prototype = val;
    while (!Object.prototype.hasOwnProperty.call(prototype, 'entries')) {
      prototype = Object.getPrototypeOf(prototype);
    }
    const name = prototype[Symbol.toStringTag];
    const iterator = entries.call(val);
    if (
      // Its iterator is named the same way, but it can hold any value.
      name === 'Map' ||
      toString.call(iterator) !== `[object ${name} Iterator]`
    ) {
      return undefined;
    }
    const pairs: Array<[string, unknown]> = [];
    if (hitMaxDepth) {
      // Only the name of the class is printed.
      return pairs;
    }
    for (const pair of iterator) {
      if (pairs.length >= maxWidth) {
        // Isn't printed, but shows that there are more.
        pairs.push(['', '']);
        break;
      }
      const [key, value] = pair;
      if (
        typeof key !== 'string' ||
        (typeof value !== 'string' && !BlobAndFile.test(value))
      ) {
        return undefined;
      }
      pairs.push([key, value]);
    }
    return pairs;
  } catch {
    // A mock can inherit from the class without being an instance of it, and
    // getters and iterators can throw.
    return undefined;
  }
}

/**
 * Prints only what stays the same between runs. Node.js also keeps the time when
 * a file was created in its properties.
 */
function printFile(
  {name, size, type}: any,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
): string {
  return ++depth > config.maxDepth
    ? '[File]'
    : `File {${printObjectProperties({name, size, type}, config, indentation, depth, refs, printer)}}`;
}

function printPairs(
  pairs: Array<[string, unknown]>,
  val: any,
  name: string,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
): string {
  const entries = printIteratorEntries(
    pairs.values(),
    config,
    indentation,
    depth,
    refs,
    (value, config, indentation, depth, refs) => {
      const plugin =
        typeof value === 'string'
          ? undefined
          : findPlugin(config.plugins, value);
      return (plugin === null || plugin === BlobAndFile ? printFile : printer)(
        value,
        config,
        indentation,
        depth,
        refs,
      );
    },
    ' => ',
  );
  // Without symbols, because Node.js 22 keeps the entries of `FormData` in one.
  const properties = printObjectProperties(
    Object.fromEntries(Object.entries(val)),
    config,
    indentation,
    depth,
    refs,
    printer,
  );
  const separator = entries && properties && config.min ? ', ' : '';
  const contents =
    (properties ? entries.trimEnd() : entries) + separator + properties;

  return `${name} {${contents}}`;
}

/**
 * Handles more complex objects (such as objects with circular references,
 * maps and sets etc.)
 */
function printComplexValue(
  val: any,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
  hasCalledToJSON?: boolean,
): string {
  if (refs.includes(val)) {
    return '[Circular]';
  }
  refs = [...refs, val];

  const hitMaxDepth = ++depth > config.maxDepth;
  if (
    !hitMaxDepth &&
    !hasCalledToJSON &&
    config.callToJSON &&
    val.toJSON &&
    typeof val.toJSON === 'function'
  ) {
    return printer(val.toJSON(), config, indentation, depth, refs, true);
  }

  const min = config.min;

  const toStringed = toString.call(val);
  if (toStringed === '[object Arguments]') {
    return hitMaxDepth
      ? '[Arguments]'
      : `${min ? '' : 'Arguments '}[${printListItems(
          val,
          config,
          indentation,
          depth,
          refs,
          printer,
        )}]`;
  }
  if (isToStringedArrayType(toStringed)) {
    if (hitMaxDepth) {
      return `[${val.constructor.name}]`;
    }
    const items = getListItems(val, toStringed);
    return `${
      min || (!config.printBasicPrototype && val.constructor.name === 'Array')
        ? ''
        : `${val.constructor.name} `
    }[${printListItems(items, config, indentation, depth, refs, printer)}]`;
  }
  if (toStringed === '[object Map]') {
    return hitMaxDepth
      ? '[Map]'
      : `Map {${printIteratorEntries(
          val.entries(),
          config,
          indentation,
          depth,
          refs,
          printer,
          ' => ',
        )}}`;
  }
  if (toStringed === '[object Set]') {
    return hitMaxDepth
      ? '[Set]'
      : `Set {${printIteratorValues(
          val.values(),
          config,
          indentation,
          depth,
          refs,
          printer,
        )}}`;
  }

  const pairs = getPairs(val, toStringed, hitMaxDepth, config.maxWidth);
  if (pairs) {
    const constructorName = getConstructorName(val);
    // An anonymous subclass has no name.
    const name =
      constructorName === 'Object' ? toStringed.slice(8, -1) : constructorName;
    return hitMaxDepth
      ? `[${name}]`
      : printPairs(pairs, val, name, config, indentation, depth, refs);
  }

  // Avoid failure to serialize global window object in jsdom test environment.
  // For example, not even relevant if window is prop of React element.
  return hitMaxDepth || val === globalWindow
    ? `[${getConstructorName(val)}]`
    : `${
        min ||
        (!config.printBasicPrototype && getConstructorName(val) === 'Object')
          ? ''
          : `${getConstructorName(val)} `
      }{${printObjectProperties(
        val,
        config,
        indentation,
        depth,
        refs,
        printer,
      )}}`;
}

function isNewPlugin(plugin: Plugin): plugin is NewPlugin {
  return (plugin as NewPlugin).serialize != null;
}

function printPlugin(
  plugin: Plugin,
  val: any,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
): string {
  let printed;

  try {
    printed = isNewPlugin(plugin)
      ? plugin.serialize(val, config, indentation, depth, refs, printer)
      : plugin.print(
          val,
          valChild => printer(valChild, config, indentation, depth, refs),
          str => {
            const indentationNext = indentation + config.indent;
            return (
              indentationNext +
              str.replaceAll(NEWLINE_REGEXP, `\n${indentationNext}`)
            );
          },
          {
            edgeSpacing: config.spacingOuter,
            min: config.min,
            spacing: config.spacingInner,
          },
          config.colors,
        );
  } catch (error: any) {
    throw new PrettyFormatPluginError(error.message, error.stack);
  }
  if (typeof printed !== 'string') {
    throw new TypeError(
      `pretty-format: Plugin must return type "string" but instead returned "${typeof printed}".`,
    );
  }
  return printed;
}

const BUILT_IN_PLUGINS: ReadonlySet<Plugin> = new Set<Plugin>([
  AsymmetricMatcher,
  BlobAndFile,
  DOMCollection,
  DOMElement,
  Immutable,
  ReactElement,
  ReactTestComponent,
]);

// Cleared once per `format` call: a caller can change its array between calls.
let cachedPlugins: Plugins | undefined;
let cachedCustomPlugins: Plugins = [];

function getCustomPlugins(plugins: Plugins): Plugins {
  if (plugins !== cachedPlugins) {
    cachedPlugins = plugins;
    cachedCustomPlugins = plugins.filter(
      plugin => !BUILT_IN_PLUGINS.has(plugin),
    );
  }
  return cachedCustomPlugins;
}

const isPrimitive = (val: unknown) =>
  val === null || (typeof val !== 'object' && typeof val !== 'function');

// Whether an array or object lacks every property that the built-in plugins
// look for. Their `test` functions and this one must agree.
function isPlain(val: any): boolean {
  try {
    const {constructor} = val;
    // `DOMElement` also reads these if a value has no constructor name.
    const isPlainType =
      constructor === undefined
        ? val.tagName === undefined && val.hasAttribute === undefined
        : constructor.name === 'Object' || constructor.name === 'Array';
    return (
      isPlainType &&
      val.$$typeof === undefined &&
      val.nodeType === undefined &&
      val['@@__IMMUTABLE_ITERABLE__@@'] === undefined &&
      val['@@__IMMUTABLE_RECORD__@@'] === undefined &&
      val[Symbol.toStringTag] === undefined
    );
  } catch {
    return false;
  }
}

function findPlugin(plugins: Plugins, val: unknown) {
  if (plugins.length === 0) {
    return null;
  }

  const customPlugins = getCustomPlugins(plugins);
  const hasBuiltInPlugins = customPlugins.length !== plugins.length;
  // Most values, and all property names, cannot match a built-in plugin.
  const candidates =
    hasBuiltInPlugins && !isPrimitive(val) && !isPlain(val)
      ? plugins
      : customPlugins;

  for (const plugin of candidates) {
    try {
      if (plugin.test(val)) {
        return plugin;
      }
    } catch (error: any) {
      throw new PrettyFormatPluginError(error.message, error.stack);
    }
  }

  return null;
}

function printer(
  val: unknown,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
  hasCalledToJSON?: boolean,
): string {
  const plugin = findPlugin(config.plugins, val);
  if (plugin !== null) {
    return printPlugin(plugin, val, config, indentation, depth, refs);
  }

  const basicResult = printBasicValue(
    val,
    config.printFunctionName,
    config.escapeRegex,
    config.escapeString,
  );
  if (basicResult !== null) {
    return basicResult;
  }

  return printComplexValue(
    val,
    config,
    indentation,
    depth,
    refs,
    hasCalledToJSON,
  );
}

const DEFAULT_THEME: Theme = {
  comment: 'gray',
  content: 'reset',
  prop: 'yellow',
  tag: 'cyan',
  value: 'green',
};

const DEFAULT_THEME_KEYS = Object.keys(DEFAULT_THEME) as Array<
  keyof typeof DEFAULT_THEME
>;

// could be replaced by `satisfies` operator in the future: https://github.com/microsoft/TypeScript/issues/47920
const toOptionsSubtype = <T extends Options>(options: T) => options;

export const DEFAULT_OPTIONS = toOptionsSubtype({
  callToJSON: true,
  compareKeys: undefined,
  escapeRegex: false,
  escapeString: true,
  highlight: false,
  indent: 2,
  maxDepth: Infinity,
  maxWidth: Infinity,
  min: false,
  plugins: [],
  printBasicPrototype: true,
  printFunctionName: true,
  theme: DEFAULT_THEME,
});

function validateOptions(options: OptionsReceived) {
  for (const key of Object.keys(options)) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_OPTIONS, key)) {
      throw new Error(`pretty-format: Unknown option "${key}".`);
    }
  }

  if (options.min && options.indent !== undefined && options.indent !== 0) {
    throw new Error(
      'pretty-format: Options "min" and "indent" cannot be used together.',
    );
  }

  if (options.theme === undefined) {
    return;
  }

  if (options.theme === null) {
    throw new Error('pretty-format: Option "theme" must not be null.');
  }

  if (typeof options.theme !== 'object') {
    throw new TypeError(
      `pretty-format: Option "theme" must be of type "object" but instead received "${typeof options.theme}".`,
    );
  }
}

let ansiStyles: typeof import('ansi-styles') | undefined;

const getColorsHighlight = (options: OptionsReceived): Colors =>
  DEFAULT_THEME_KEYS.reduce((colors, key) => {
    const value =
      options.theme && options.theme[key] !== undefined
        ? options.theme[key]
        : DEFAULT_THEME[key];
    // `ansi-styles` builds its tables every time it is required.
    ansiStyles ??= require('ansi-styles') as typeof import('ansi-styles');
    const color = value && (ansiStyles as any)[value];
    if (
      color &&
      typeof color.close === 'string' &&
      typeof color.open === 'string'
    ) {
      colors[key] = color;
    } else {
      throw new Error(
        `pretty-format: Option "theme" has a key "${key}" whose value "${value}" is undefined in ansi-styles.`,
      );
    }
    return colors;
  }, Object.create(null));

const getColorsEmpty = (): Colors =>
  DEFAULT_THEME_KEYS.reduce((colors, key) => {
    colors[key] = {close: '', open: ''};
    return colors;
  }, Object.create(null));

const getPrintFunctionName = (options?: OptionsReceived) =>
  options?.printFunctionName ?? DEFAULT_OPTIONS.printFunctionName;

const getEscapeRegex = (options?: OptionsReceived) =>
  options?.escapeRegex ?? DEFAULT_OPTIONS.escapeRegex;

const getEscapeString = (options?: OptionsReceived) =>
  options?.escapeString ?? DEFAULT_OPTIONS.escapeString;

const getConfig = (options?: OptionsReceived): Config => ({
  callToJSON: options?.callToJSON ?? DEFAULT_OPTIONS.callToJSON,
  colors: options?.highlight ? getColorsHighlight(options) : getColorsEmpty(),
  compareKeys:
    typeof options?.compareKeys === 'function' || options?.compareKeys === null
      ? options.compareKeys
      : DEFAULT_OPTIONS.compareKeys,
  escapeRegex: getEscapeRegex(options),
  escapeString: getEscapeString(options),
  indent: options?.min
    ? ''
    : createIndent(options?.indent ?? DEFAULT_OPTIONS.indent),
  maxDepth: options?.maxDepth ?? DEFAULT_OPTIONS.maxDepth,
  maxWidth: options?.maxWidth ?? DEFAULT_OPTIONS.maxWidth,
  min: options?.min ?? DEFAULT_OPTIONS.min,
  plugins: options?.plugins ?? DEFAULT_OPTIONS.plugins,
  printBasicPrototype: options?.printBasicPrototype ?? true,
  printFunctionName: getPrintFunctionName(options),
  spacingInner: options?.min ? ' ' : '\n',
  spacingOuter: options?.min ? '' : '\n',
});

function createIndent(indent: number): string {
  return Array.from({length: indent + 1}).join(' ');
}

/**
 * Returns a presentation string of your `val` object
 * @param val any potential JavaScript object
 * @param options Custom settings
 */
export function format(val: unknown, options?: OptionsReceived): string {
  cachedPlugins = undefined;
  if (options) {
    validateOptions(options);
    if (options.plugins) {
      const plugin = findPlugin(options.plugins, val);
      if (plugin !== null) {
        globalWindow = readGlobalWindow();
        return printPlugin(plugin, val, getConfig(options), '', 0, []);
      }
    }
  }

  const basicResult = printBasicValue(
    val,
    getPrintFunctionName(options),
    getEscapeRegex(options),
    getEscapeString(options),
  );
  if (basicResult !== null) {
    return basicResult;
  }

  globalWindow = readGlobalWindow();
  return printComplexValue(val, getConfig(options), '', 0, []);
}

export const plugins = {
  AsymmetricMatcher,
  BlobAndFile,
  DOMCollection,
  DOMElement,
  Immutable,
  ReactElement,
  ReactTestComponent,
};

export default format;
