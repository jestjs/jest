/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config, NewPlugin, Printer, Refs} from '../types';
import {
  printChildren,
  printElement,
  printElementAsLeaf,
  printProps,
} from './lib/markup';

const LEGACY_ELEMENT = Symbol.for('react.element'); // React 18 and older
const ELEMENT = Symbol.for('react.transitional.element'); // React 19
const FRAGMENT = Symbol.for('react.fragment');
const SUSPENSE = Symbol.for('react.suspense');
const FORWARD_REF = Symbol.for('react.forward_ref');
const MEMO = Symbol.for('react.memo');
const CONTEXT = Symbol.for('react.context');
const LEGACY_PROVIDER = Symbol.for('react.provider');
const CONSUMER = Symbol.for('react.consumer');

// Given element.props.children, or subtree during recursive traversal,
// return flattened array of children.
const getChildren = (arg: unknown, children: Array<unknown> = []) => {
  if (Array.isArray(arg)) {
    for (const item of arg) {
      getChildren(item, children);
    }
  } else if (arg != null && arg !== false && arg !== '') {
    children.push(arg);
  }
  return children;
};

const getType = (element: any) => {
  const type = element.type;
  if (typeof type === 'string') {
    return type;
  }
  if (typeof type === 'function') {
    return type.displayName || type.name || 'Unknown';
  }

  if (type === FRAGMENT) {
    return 'React.Fragment';
  }
  if (type === SUSPENSE) {
    return 'React.Suspense';
  }
  if (typeof type === 'object' && type !== null) {
    // A context object is the consumer in React 18, and the provider in React 19.
    const isLegacy = element.$$typeof === LEGACY_ELEMENT;

    switch (type.$$typeof) {
      case isLegacy ? LEGACY_PROVIDER : CONTEXT:
        return 'Context.Provider';
      case isLegacy ? CONTEXT : CONSUMER:
        return 'Context.Consumer';
      case FORWARD_REF: {
        if (type.displayName) {
          return type.displayName;
        }

        const functionName = type.render.displayName || type.render.name || '';

        return functionName === ''
          ? 'ForwardRef'
          : `ForwardRef(${functionName})`;
      }
      case MEMO: {
        const functionName =
          type.displayName || type.type.displayName || type.type.name || '';

        return functionName === '' ? 'Memo' : `Memo(${functionName})`;
      }
    }
  }
  return 'UNDEFINED';
};

const getPropKeys = (element: any) => {
  const {props} = element;

  return Object.keys(props)
    .filter(key => key !== 'children' && props[key] !== undefined)
    .sort();
};

export const serialize: NewPlugin['serialize'] = (
  element: any,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
  printer: Printer,
) =>
  ++depth > config.maxDepth
    ? printElementAsLeaf(getType(element), config)
    : printElement(
        getType(element),
        printProps(
          getPropKeys(element),
          element.props,
          config,
          indentation + config.indent,
          depth,
          refs,
          printer,
        ),
        printChildren(
          getChildren(element.props.children),
          config,
          indentation + config.indent,
          depth,
          refs,
          printer,
        ),
        config,
        indentation,
      );

export const test: NewPlugin['test'] = (val: any) =>
  typeof val === 'object' &&
  val !== null &&
  (val.$$typeof === ELEMENT || val.$$typeof === LEGACY_ELEMENT);

const plugin: NewPlugin = {serialize, test};

export default plugin;
