/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable sort-keys */

import fs from 'node:fs';
import path from 'node:path';
import eslintJs from '@eslint/js';
import eslintMarkdown from '@eslint/markdown';
import eslintPluginEslintCommentsConfigs from '@eslint-community/eslint-plugin-eslint-comments/configs';
import {defineConfig, globalIgnores} from 'eslint/config';
import {createTypeScriptImportResolver} from 'eslint-import-resolver-typescript';
import eslintPluginImportX from 'eslint-plugin-import-x';
import eslintPluginJest from 'eslint-plugin-jest';
import eslintPluginJsdoc from 'eslint-plugin-jsdoc';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import eslintPluginPromise from 'eslint-plugin-promise';
import eslintPluginRegexp from 'eslint-plugin-regexp';
import eslintPluginUnicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import {sync as readPkg} from 'read-pkg';
import typescriptEslint from 'typescript-eslint';
import eslintPluginLocal from './.eslintplugin/index.mjs';

function getPackages() {
  const PACKAGES_DIR = path.resolve(import.meta.dirname, 'packages');
  const packages = fs
    .readdirSync(PACKAGES_DIR)
    .map(file => path.resolve(PACKAGES_DIR, file))
    .filter(f => fs.lstatSync(path.resolve(f)).isDirectory())
    .filter(f => fs.existsSync(path.join(path.resolve(f), 'package.json')));
  return packages.map(packageDir => {
    const pkg = readPkg({cwd: packageDir});
    return pkg.name;
  });
}

const config = defineConfig(
  eslintJs.configs.recommended,
  eslintMarkdown.configs.recommended,
  ...eslintMarkdown.configs.processor,
  eslintPluginImportX.flatConfigs.errors,
  eslintPluginEslintCommentsConfigs.recommended,
  {
    extends: [eslintPluginUnicorn.configs.recommended],
    files: ['**/*.{js,jsx,cjs,mjs,ts,tsx,cts,mts}'],
  },
  eslintPluginPromise.configs['flat/recommended'],
  eslintPluginRegexp.configs['flat/recommended'],
  eslintPluginPrettierRecommended,
  {
    languageOptions: {globals: {...globals.builtins, console: 'readonly'}},
    plugins: {jsdoc: eslintPluginJsdoc, local: eslintPluginLocal},
    settings: {
      'import-x/ignore': ['react-native'],
      // using `new RegExp` makes sure to escape `/`
      'import-x/internal-regex': new RegExp(
        getPackages()
          .map(pkg => `^${pkg}$`)
          .join('|'),
      ).source,
      'import-x/resolver-next': createTypeScriptImportResolver(),
    },
    rules: {
      'regexp/no-super-linear-move': 'error',
      'accessor-pairs': ['warn', {setWithoutGet: true}],
      'block-scoped-var': 'off',
      'callback-return': 'off',
      camelcase: ['off', {properties: 'always'}],
      complexity: 'off',
      'consistent-return': 'warn',
      'consistent-this': ['off', 'self'],
      'constructor-super': 'error',
      'default-case': 'off',
      'dot-notation': 'off',
      eqeqeq: ['error', 'smart'],
      '@eslint-community/eslint-comments/disable-enable-pair': [
        'error',
        {allowWholeFile: true},
      ],
      '@eslint-community/eslint-comments/no-unused-disable': 'error',
      'func-names': 'off',
      'func-style': ['off', 'declaration'],
      'global-require': 'off',
      'guard-for-in': 'off',
      'handle-callback-err': 'off',
      'id-length': 'off',
      'id-match': 'off',
      'import-x/no-duplicates': 'error',
      'import-x/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: [
            '**/__mocks__/**',
            '**/__tests__/**',
            '**/__typetests__/**',
            '**/?(*.)(spec|test).js?(x)',
            'scripts/**',
            'babel.config.js',
            'testSetupFile.js',
            'eslint.config.mjs',
            'yarn.config.cjs',
          ],
        },
      ],
      'import-x/no-unresolved': ['error', {ignore: ['fsevents']}],
      'import-x/order': [
        'error',
        {
          alphabetize: {
            order: 'asc',
          },
          // this is the default order except for added `internal` in the middle
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
          ],
          'newlines-between': 'never',
        },
      ],
      'init-declarations': 'off',
      'jsdoc/check-alignment': 'error',
      'lines-around-comment': 'off',
      'max-depth': 'off',
      'max-nested-callbacks': 'off',
      'max-params': 'off',
      'max-statements': 'off',
      'new-cap': 'off',
      'new-parens': 'error',
      'newline-after-var': 'off',
      'no-alert': 'off',
      'no-array-constructor': 'error',
      'no-bitwise': 'warn',
      'no-caller': 'error',
      'no-case-declarations': 'off',
      'no-class-assign': 'warn',
      'no-cond-assign': 'off',
      'no-confusing-arrow': 'off',
      'no-console': [
        'warn',
        {allow: ['warn', 'error', 'time', 'timeEnd', 'timeStamp']},
      ],
      'no-const-assign': 'error',
      'no-constant-condition': 'error',
      'no-constant-binary-expression': 'error',
      'no-continue': 'off',
      'no-control-regex': 'off',
      'no-debugger': 'error',
      'no-delete-var': 'error',
      'no-div-regex': 'off',
      'no-dupe-args': 'error',
      'no-dupe-class-members': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-duplicate-imports': 'error',
      'no-else-return': 'off',
      'no-empty': 'off',
      'no-empty-character-class': 'warn',
      'no-empty-pattern': 'warn',
      'no-eq-null': 'off',
      'no-eval': 'error',
      'no-ex-assign': 'warn',
      'no-extend-native': 'warn',
      'no-extra-bind': 'warn',
      'no-extra-boolean-cast': 'warn',
      'no-fallthrough': 'warn',
      'no-floating-decimal': 'error',
      'no-func-assign': 'error',
      'no-implicit-coercion': 'off',
      'no-implied-eval': 'error',
      'no-inline-comments': 'off',
      'no-inner-declarations': 'off',
      'no-invalid-regexp': 'warn',
      'no-invalid-this': 'off',
      'no-irregular-whitespace': 'error',
      'no-iterator': 'off',
      'no-label-var': 'warn',
      'no-labels': ['error', {allowLoop: true, allowSwitch: true}],
      'no-lonely-if': 'off',
      'no-loop-func': 'off',
      'no-magic-numbers': 'off',
      'no-mixed-requires': 'off',
      'no-mixed-spaces-and-tabs': 'error',
      'no-multi-str': 'error',
      'no-multiple-empty-lines': 'off',
      'no-native-reassign': ['error', {exceptions: ['Map', 'Set']}],
      'no-negated-in-lhs': 'error',
      'no-new': 'warn',
      'no-new-func': 'error',
      'no-new-object': 'warn',
      'no-new-require': 'off',
      'no-new-wrappers': 'warn',
      'no-obj-calls': 'error',
      'no-octal': 'warn',
      'no-octal-escape': 'warn',
      'no-param-reassign': 'off',
      'no-plusplus': 'off',
      'no-process-env': 'off',
      'no-process-exit': 'off',
      'no-proto': 'error',
      'no-prototype-builtins': 'error',
      'no-redeclare': 'warn',
      'no-regex-spaces': 'warn',
      'no-restricted-globals': [
        'error',
        {message: 'Use `globalThis` instead.', name: 'global'},
      ],
      'no-restricted-imports': [
        'error',
        {message: 'Please use graceful-fs instead.', name: 'fs'},
        {message: 'Please use graceful-fs instead.', name: 'node:fs'},
      ],
      'no-restricted-modules': 'off',
      'no-restricted-syntax': 'off',
      'no-return-assign': 'off',
      'no-script-url': 'error',
      'no-self-compare': 'warn',
      'no-sequences': 'warn',
      'no-shadow': 'off',
      'no-shadow-restricted-names': 'warn',
      'no-sparse-arrays': 'error',
      'no-sync': 'off',
      'no-ternary': 'off',
      'no-this-before-super': 'error',
      'no-throw-literal': 'error',
      'no-undef': 'error',
      'no-undef-init': 'off',
      'no-undefined': 'off',
      'no-underscore-dangle': 'off',
      'no-unneeded-ternary': 'warn',
      'no-unreachable': 'error',
      'no-unused-expressions': 'off',
      'no-unused-vars': ['error', {argsIgnorePattern: '^_'}],
      'no-use-before-define': 'off',
      'no-useless-call': 'error',
      'no-useless-computed-key': 'error',
      'no-useless-concat': 'error',
      'no-var': 'error',
      'no-void': 'off',
      'no-warn-comments': 'off',
      'no-with': 'off',
      'object-shorthand': 'error',
      'one-var': ['warn', {initialized: 'never'}],
      'operator-assignment': ['warn', 'always'],
      'operator-linebreak': 'off',
      'padded-blocks': 'off',
      'prefer-arrow-callback': ['error', {allowNamedFunctions: true}],
      'prefer-const': 'error',
      'prefer-template': 'error',

      'promise/always-return': 'off',
      'promise/catch-or-return': 'off',
      'promise/no-callback-in-promise': 'off',

      quotes: [
        'error',
        'single',
        {allowTemplateLiterals: false, avoidEscape: true},
      ],
      radix: 'warn',
      'require-jsdoc': 'off',
      'require-yield': 'off',
      'sort-imports': ['error', {ignoreDeclarationSort: true}],
      'sort-keys': 'error',
      'sort-vars': 'off',
      'spaced-comment': ['off', 'always', {exceptions: ['eslint', 'global']}],
      strict: 'off',
      'use-isnan': 'error',
      'valid-jsdoc': 'off',
      'valid-typeof': 'error',
      'vars-on-top': 'off',
      'wrap-iife': 'off',
      'wrap-regex': 'off',
      yoda: 'off',

      // Needs Node 20 as minimum
      'unicorn/no-array-reverse': 'off',
      'unicorn/no-array-sort': 'off',

      // doesn't work without ESModuleInterop
      'unicorn/import-style': 'off',
      // we're a CJS project
      'unicorn/prefer-module': 'off',

      // enforced by `@typescript-eslint/no-this-alias` already
      'unicorn/no-this-assignment': 'off',

      // Not an issue with TypeScript
      'unicorn/no-array-callback-reference': 'off',

      // reduce is fine
      'unicorn/no-array-reduce': 'off',

      // this is very aggressive (600+ files changed). might make sense to apply bit by bit over time?
      'unicorn/name-replacements': 'off',

      // nah
      'unicorn/consistent-destructuring': 'off',
      'unicorn/no-lonely-if': 'off',
      'unicorn/no-null': 'off',
      'unicorn/no-process-exit': 'off',
      'unicorn/no-useless-undefined': 'off',
      'unicorn/prefer-event-target': 'off',
      'unicorn/prefer-switch': 'off',
      'unicorn/prefer-ternary': 'off',
      'unicorn/prefer-top-level-await': 'off',
      'unicorn/switch-case-braces': 'off',

      // TODO: decide whether or not we want these
      'unicorn/filename-case': 'off',
      'unicorn/prefer-reflect-apply': 'off',
      'unicorn/prefer-string-raw': 'off',
      'unicorn/prefer-structured-clone': 'off',
      'unicorn/prefer-export-from': 'off',

      // TODO: evaluate. These were enabled before, but report more since v81
      'unicorn/isolated-functions': 'off',
      'unicorn/no-immediate-mutation': 'off',
      'unicorn/no-negated-condition': 'off',
      'unicorn/no-useless-length-check': 'off',
      'unicorn/numeric-separators-style': 'off',
      'unicorn/prefer-class-fields': 'off',
      'unicorn/prefer-default-parameters': 'off',
      'unicorn/prefer-logical-operator-over-ternary': 'off',
      'unicorn/prefer-math-trunc': 'off',
      'unicorn/prefer-simple-condition-first': 'off',
      'unicorn/prefer-string-replace-all': 'off',

      // TODO: evaluate
      'unicorn/better-dom-traversing': 'off',
      'unicorn/class-reference-in-static-methods': 'off',
      'unicorn/consistent-boolean-name': 'off',
      'unicorn/consistent-class-member-order': 'off',
      'unicorn/consistent-compound-words': 'off',
      'unicorn/consistent-conditional-object-spread': 'off',
      'unicorn/consistent-export-decorator-position': 'off',
      'unicorn/consistent-json-file-read': 'off',
      'unicorn/consistent-optional-chaining': 'off',
      'unicorn/consistent-tuple-labels': 'off',
      'unicorn/default-export-style': 'off',
      'unicorn/explicit-timer-delay': 'off',
      'unicorn/logical-assignment-operators': 'off',
      'unicorn/max-nested-calls': 'off',
      'unicorn/no-accidental-bitwise-operator': 'off',
      'unicorn/no-adjacent-block-comments': 'off',
      'unicorn/no-array-concat-in-loop': 'off',
      'unicorn/no-array-fill-with-reference-type': 'off',
      'unicorn/no-array-from-fill': 'off',
      'unicorn/no-array-sort-for-min-max': 'off',
      'unicorn/no-array-splice': 'off',
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      'unicorn/no-async-iterator-callback': 'off',
      'unicorn/no-blob-to-file': 'off',
      'unicorn/no-boolean-sort-comparator': 'off',
      'unicorn/no-break-in-nested-loop': 'off',
      'unicorn/no-canvas-to-image': 'off',
      'unicorn/no-chained-comparison': 'off',
      'unicorn/no-collection-bracket-access': 'off',
      'unicorn/no-computed-property-existence-check': 'off',
      'unicorn/no-conflicting-constraints': 'off',
      'unicorn/no-confusing-array-splice': 'off',
      'unicorn/no-confusing-array-with': 'off',
      'unicorn/no-constant-zero-expression': 'off',
      'unicorn/no-declarations-before-early-exit': 'off',
      'unicorn/no-double-comparison': 'off',
      'unicorn/no-duplicate-if-branches': 'off',
      'unicorn/no-duplicate-logical-operands': 'off',
      'unicorn/no-duplicate-loops': 'off',
      'unicorn/no-duplicate-set-values': 'off',
      'unicorn/no-error-property-assignment': 'off',
      'unicorn/no-exports-in-scripts': 'off',
      'unicorn/no-global-object-property-assignment': 'off',
      'unicorn/no-impossible-length-comparison': 'off',
      'unicorn/no-incomplete-accessor-override': 'off',
      'unicorn/no-incorrect-query-selector': 'off',
      'unicorn/no-incorrect-template-string-interpolation': 'off',
      'unicorn/no-ineffective-csp-directives': 'off',
      'unicorn/no-invalid-argument-count': 'off',
      'unicorn/no-invalid-boolean-attribute-value': 'off',
      'unicorn/no-invalid-character-comparison': 'off',
      'unicorn/no-invalid-dom-token': 'off',
      'unicorn/no-invalid-integrity': 'off',
      'unicorn/no-invalid-intl-options': 'off',
      'unicorn/no-invalid-property-descriptor': 'off',
      'unicorn/no-invalid-response-options': 'off',
      'unicorn/no-invalid-style-set-property': 'off',
      'unicorn/no-invalid-temporal-arithmetic': 'off',
      'unicorn/no-invalid-url-protocol-comparison': 'off',
      'unicorn/no-invalid-well-known-symbol-methods': 'off',
      'unicorn/no-late-current-target-access': 'off',
      'unicorn/no-late-event-control': 'off',
      'unicorn/no-leading-empty-lines': 'off',
      'unicorn/no-loop-iterable-mutation': 'off',
      'unicorn/no-magic-escape-sequences': 'off',
      'unicorn/no-mismatched-map-key': 'off',
      'unicorn/no-misrefactored-assignment': 'off',
      'unicorn/no-multiple-promise-resolver-calls': 'off',
      'unicorn/no-negated-array-predicate': 'off',
      'unicorn/no-negated-comparison': 'off',
      'unicorn/no-non-function-verb-prefix': 'off',
      'unicorn/no-nonstandard-builtin-properties': 'off',
      'unicorn/no-object-methods-with-collections': 'off',
      'unicorn/no-optional-chaining-on-undeclared-variable': 'off',
      'unicorn/no-prevent-default-in-passive-listener': 'off',
      'unicorn/no-redundant-comparison': 'off',
      'unicorn/no-return-array-push': 'off',
      'unicorn/no-selector-as-dom-name': 'off',
      'unicorn/no-shorthand-property-overrides': 'off',
      'unicorn/no-subtraction-comparison': 'off',
      'unicorn/no-this-outside-of-class': 'off',
      'unicorn/no-top-level-assignment-in-function': 'off',
      'unicorn/no-top-level-side-effects': 'off',
      'unicorn/no-transition-all': 'off',
      'unicorn/no-uncalled-method': 'off',
      'unicorn/no-undeclared-class-members': 'off',
      'unicorn/no-unnecessary-array-flat-map': 'off',
      'unicorn/no-unnecessary-boolean-comparison': 'off',
      'unicorn/no-unnecessary-fetch-options': 'off',
      'unicorn/no-unnecessary-global-this': 'off',
      'unicorn/no-unnecessary-nested-ternary': 'off',
      'unicorn/no-unnecessary-parameters': 'off',
      'unicorn/no-unnecessary-splice': 'off',
      'unicorn/no-unnecessary-string-trim': 'off',
      'unicorn/no-unreadable-for-of-expression': 'off',
      'unicorn/no-unreadable-object-destructuring': 'off',
      'unicorn/no-unsafe-buffer-conversion': 'off',
      'unicorn/no-unsafe-json-serialization': 'off',
      'unicorn/no-unsafe-promise-all-settled-values': 'off',
      'unicorn/no-unsafe-property-key': 'off',
      'unicorn/no-unsafe-sqlite-interpolation': 'off',
      'unicorn/no-unsafe-string-replacement': 'off',
      'unicorn/no-unused-builtin-method-return': 'off',
      'unicorn/no-unused-iterator-helper': 'off',
      'unicorn/no-url-in-search-params': 'off',
      'unicorn/no-useless-boolean-cast': 'off',
      'unicorn/no-useless-coercion': 'off',
      'unicorn/no-useless-compound-assignment': 'off',
      'unicorn/no-useless-concat': 'off',
      'unicorn/no-useless-continue': 'off',
      'unicorn/no-useless-delete-check': 'off',
      'unicorn/no-useless-else': 'off',
      'unicorn/no-useless-logical-operand': 'off',
      'unicorn/no-useless-override': 'off',
      'unicorn/no-useless-re-export': 'off',
      'unicorn/no-useless-recursion': 'off',
      'unicorn/no-useless-set-construction': 'off',
      'unicorn/no-useless-template-literals': 'off',
      'unicorn/no-using-resource-escape': 'off',
      'unicorn/no-xor-as-exponentiation': 'off',
      'unicorn/operator-assignment': 'off',
      'unicorn/prefer-abort-signal-any': 'off',
      'unicorn/prefer-abort-signal-timeout': 'off',
      'unicorn/prefer-add-event-listener-options': 'off',
      'unicorn/prefer-aggregate-error': 'off',
      'unicorn/prefer-array-from-async': 'off',
      'unicorn/prefer-array-from-map': 'off',
      'unicorn/prefer-array-from-range': 'off',
      'unicorn/prefer-array-iterable-methods': 'off',
      'unicorn/prefer-array-last-methods': 'off',
      'unicorn/prefer-array-slice': 'off',
      'unicorn/prefer-await': 'off',
      'unicorn/prefer-block-statement-over-iife': 'off',
      'unicorn/prefer-boolean-return': 'off',
      'unicorn/prefer-combined-guards': 'off',
      'unicorn/prefer-continue': 'off',
      'unicorn/prefer-direct-iteration': 'off',
      'unicorn/prefer-dom-node-html-methods': 'off',
      'unicorn/prefer-dom-node-replace-children': 'off',
      'unicorn/prefer-early-return': 'off',
      'unicorn/prefer-else-if': 'off',
      'unicorn/prefer-escaped-irregular-whitespace': 'off',
      'unicorn/prefer-flat-math-min-max': 'off',
      'unicorn/prefer-get-or-insert-computed': 'off',
      'unicorn/prefer-global-number-constants': 'off',
      'unicorn/prefer-group-by': 'off',
      'unicorn/prefer-has-check': 'off',
      'unicorn/prefer-hoisting-branch-code': 'off',
      'unicorn/prefer-https': 'off',
      'unicorn/prefer-identifier-import-export-specifiers': 'off',
      'unicorn/prefer-includes-over-repeated-comparisons': 'off',
      'unicorn/prefer-iterable-in-constructor': 'off',
      'unicorn/prefer-iterator-helpers': 'off',
      'unicorn/prefer-iterator-to-array': 'off',
      'unicorn/prefer-iterator-to-array-at-end': 'off',
      'unicorn/prefer-iterator-zip': 'off',
      'unicorn/prefer-location-assign': 'off',
      'unicorn/prefer-map-from-entries': 'off',
      'unicorn/prefer-map-get': 'off',
      'unicorn/prefer-math-abs': 'off',
      'unicorn/prefer-math-constants': 'off',
      'unicorn/prefer-minimal-ternary': 'off',
      'unicorn/prefer-named-character-references': 'off',
      'unicorn/prefer-number-coercion': 'off',
      'unicorn/prefer-number-is-safe-integer': 'off',
      'unicorn/prefer-object-define-properties': 'off',
      'unicorn/prefer-object-destructuring-defaults': 'off',
      'unicorn/prefer-object-iterable-methods': 'off',
      'unicorn/prefer-observer-apis': 'off',
      'unicorn/prefer-options-parameter': 'off',
      'unicorn/prefer-path2d': 'off',
      'unicorn/prefer-private-class-fields': 'off',
      'unicorn/prefer-promise-static-methods': 'off',
      'unicorn/prefer-promise-try': 'off',
      'unicorn/prefer-promise-with-resolvers': 'off',
      'unicorn/prefer-queue-microtask': 'off',
      'unicorn/prefer-regexp-exec': 'off',
      'unicorn/prefer-scoped-selector': 'off',
      'unicorn/prefer-set-methods': 'off',
      'unicorn/prefer-short-escape-sequences': 'off',
      'unicorn/prefer-simple-sort-comparator': 'off',
      'unicorn/prefer-simplified-conditions': 'off',
      'unicorn/prefer-single-array-predicate': 'off',
      'unicorn/prefer-single-object-destructuring': 'off',
      'unicorn/prefer-single-replace': 'off',
      'unicorn/prefer-smaller-scope': 'off',
      'unicorn/prefer-split-limit': 'off',
      'unicorn/prefer-string-coercion': 'off',
      'unicorn/prefer-string-match-all': 'off',
      'unicorn/prefer-string-pad-start-end': 'off',
      'unicorn/prefer-string-repeat': 'off',
      'unicorn/prefer-temporal-conversion': 'off',
      'unicorn/prefer-then-catch': 'off',
      'unicorn/prefer-toggle-attribute': 'off',
      'unicorn/prefer-type-literal-last': 'off',
      'unicorn/prefer-unary-minus': 'off',
      'unicorn/prefer-unicode-code-point-escapes': 'off',
      'unicorn/prefer-url-can-parse': 'off',
      'unicorn/prefer-url-href': 'off',
      'unicorn/prefer-url-search-parameters': 'off',
      'unicorn/prefer-while-loop-condition': 'off',
      'unicorn/require-array-sort-compare': 'off',
      'unicorn/require-css-escape': 'off',
      'unicorn/require-passive-events': 'off',
      'unicorn/require-proxy-trap-boolean-return': 'off',
      'unicorn/require-spread-parentheses': 'off',
      'unicorn/require-text-decoder-streaming': 'off',
      'unicorn/single-line-block-comment-style': 'off',
    },
  },
  [
    typescriptEslint.configs.eslintRecommended,
    typescriptEslint.configs.strict,
    typescriptEslint.configs.stylistic,
    eslintPluginImportX.flatConfigs.typescript,
    {
      rules: {
        '@typescript-eslint/array-type': ['error', {default: 'generic'}],
        '@typescript-eslint/no-restricted-types': 'error',
        '@typescript-eslint/consistent-type-imports': [
          'error',
          {fixStyle: 'inline-type-imports', disallowTypeAnnotations: false},
        ],
        '@typescript-eslint/no-import-type-side-effects': 'error',
        '@typescript-eslint/no-inferrable-types': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          {argsIgnorePattern: '^_'},
        ],
        '@typescript-eslint/prefer-ts-expect-error': 'error',
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/consistent-indexed-object-style': 'off',
        // TS verifies these
        'consistent-return': 'off',
        'no-dupe-class-members': 'off',
        'no-unused-vars': 'off',
        '@typescript-eslint/no-dynamic-delete': 'off',
        // TODO: enable at some point
        '@typescript-eslint/no-explicit-any': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
        '@typescript-eslint/no-invalid-void-type': 'off',
        '@typescript-eslint/consistent-type-definitions': 'off',
        '@typescript-eslint/no-require-imports': 'off',
        'import-x/no-unresolved': 'off',
        '@typescript-eslint/no-unsafe-function-type': 'off',

        // not needed to be enforced for TS
        'import-x/namespace': 'off',
      },
    },
  ]
    .flat()
    .map(config => ({
      ...config,
      files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'],
    })),

  {
    files: [
      'packages/jest-mock/src/__tests__/index.test.ts',
      'packages/jest-mock/src/index.ts',
      'packages/pretty-format/src/__tests__/Immutable.test.ts',
      'packages/pretty-format/src/__tests__/prettyFormat.test.ts',
    ],
    rules: {
      'local/prefer-rest-params-eventually': 'warn',
      'prefer-rest-params': 'off',
    },
  },
  {
    files: [
      'packages/expect/src/index.ts',
      'packages/jest-fake-timers/src/legacyFakeTimers.ts',
      'packages/jest-jasmine2/src/jestExpect.ts',
    ],
    rules: {
      'local/prefer-spread-eventually': 'warn',
      'prefer-spread': 'off',
    },
  },
  {
    files: [
      'e2e/babel-plugin-jest-hoist/__tests__/typescript.test.ts',
      'e2e/coverage-remapping/covered.ts',
      'packages/expect/src/matchers.ts',
      'packages/expect/src/print.ts',
      'packages/expect/src/toThrowMatchers.ts',
      'packages/expect-utils/src/utils.ts',
      'packages/jest-core/src/collectHandles.ts',
      'packages/jest-core/src/plugins/UpdateSnapshotsInteractive.ts',
      'packages/jest-leak-detector/src/index.ts',
      'packages/jest-matcher-utils/src/index.ts',
      'packages/jest-mock/src/__tests__/index.test.ts',
      'packages/jest-mock/src/index.ts',
      'packages/jest-snapshot/src/index.ts',
      'packages/jest-snapshot/src/printSnapshot.ts',
      'packages/jest-snapshot/src/types.ts',
      'packages/jest-util/src/convertDescriptorToString.ts',
      'packages/pretty-format/src/index.ts',
      'packages/pretty-format/src/plugins/DOMCollection.ts',
    ],
    rules: {
      'local/no-restricted-types-eventually': [
        'warn',
        {
          types: {
            // none of these types are in use, so can be errored on
            Boolean: true,
            Number: true,
            Object: true,
            String: true,
            Symbol: true,
          },
        },
      ],
    },
  },
  {
    files: ['e2e/coverage-remapping/covered.ts'],
    rules: {
      'no-constant-binary-expression': 'off',
      'no-constant-condition': 'off',
    },
  },

  // 'eslint-plugin-jest' rules for test and test related files
  {
    files: [
      '**/__mocks__/**',
      '**/__tests__/**',
      '**/*.md/**',
      '**/*.test.*',
      'e2e/babel-plugin-jest-hoist/mockFile.js',
      'e2e/failures/macros.js',
      'e2e/test-in-root/*.js',
      'e2e/test-match/test-suites/*',
      'e2e/test-match-default/dot-spec-tests/*',
      'packages/test-utils/src/ConditionalTest.ts',
    ],
    ...eslintPluginJest.configs['flat/style'],
    ignores: ['**/__typetests__/**'],
    rules: {
      ...eslintPluginJest.configs['flat/style'].rules,
      'jest/no-alias-methods': 'error',
      'jest/no-focused-tests': 'error',
      'jest/no-identical-title': 'error',
      'jest/require-to-throw-message': 'error',
      'jest/valid-expect': 'error',
      'import-x/order': 'off',
      // we don't wanna mess with tests
      'unicorn/prefer-node-protocol': 'off',
    },
  },

  {
    files: ['e2e/__tests__/*'],
    rules: {
      'jest/no-restricted-jest-methods': [
        'error',
        {
          fn: 'Please use fixtures instead of mocks in the end-to-end tests.',
          mock: 'Please use fixtures instead of mocks in the end-to-end tests.',
          doMock:
            'Please use fixtures instead of mocks in the end-to-end tests.',
          setMock:
            'Please use fixtures instead of mocks in the end-to-end tests.',
          spyOn:
            'Please use fixtures instead of mocks in the end-to-end tests.',
        },
      ],
    },
  },

  {
    files: [
      'website/fetchSupporters.js',
      'website/src/prism/themeLight.js',
      'website/src/prism/themeDark.js',
      'website/babel.config.js',
      'website/i18n.js',
      'website/fetchSupporters.js',
    ],
    languageOptions: {
      sourceType: 'commonjs',
      globals: globals.node,
    },
  },

  {
    files: ['website/docusaurus.config.mjs'],
    languageOptions: {
      globals: globals.nodeBuiltin,
    },
  },

  {
    files: ['website/src/**/*.js', 'examples/**/*.js'],
    languageOptions: {
      parserOptions: {ecmaFeatures: {jsx: true}},
      globals: globals.browser,
    },
  },

  // to make it more suitable for running on code examples in docs/ folder
  {
    files: ['**/*.md/**'],
    languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
    linterOptions: {reportUnusedDisableDirectives: 'off'},
    rules: {
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/no-empty-interface': 'off',
      'consistent-return': 'off',
      'import-x/export': 'off',
      'import-x/no-extraneous-dependencies': 'off',
      'import-x/no-unresolved': 'off',
      'jest/no-focused-tests': 'off',
      'jest/require-to-throw-message': 'off',
      'no-console': 'off',
      'no-constant-condition': 'off',
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'prefer-regex-literals': 'off',
      'sort-keys': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/error-message': 'off',
      'unicorn/no-anonymous-default-export': 'off',
      'unicorn/no-await-expression-member': 'off',
      'unicorn/no-immediate-mutation': 'off',
      'unicorn/no-static-only-class': 'off',
      'unicorn/prefer-class-fields': 'off',
      'unicorn/prefer-number-properties': 'off',
      'unicorn/prefer-string-raw': 'off',
      'unicorn/prefer-global-this': 'off',
      'unicorn/require-module-specifiers': 'off',
      // The following disabled when upgrade ESLint to v9, some of them make sense to enable
      'prefer-template': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      'import-x/default': 'off',
      'jest/prefer-to-have-length': 'off',
      'unicorn/prefer-at': 'off',
      'unicorn/numeric-separators-style': 'off',
    },
  },
  // demonstration of matchers usage
  {
    files: ['**/UsingMatchers.md/**'],
    rules: {
      'jest/prefer-to-be': 'off',
    },
  },
  // demonstration of 'jest/valid-expect' rule
  {
    files: [
      '**/2017-05-06-jest-20-delightful-testing-multi-project-runner.md/**',
    ],
    rules: {
      'jest/valid-expect': 'off',
    },
  },
  // Jest 11 did not had `toHaveLength` matcher
  {
    files: ['**/2016-04-12-jest-11.md/**'],
    rules: {
      'jest/prefer-to-have-length': 'off',
    },
  },
  // snapshot in an example needs to keep escapes
  {
    files: [
      '**/2017-02-21-jest-19-immersive-watch-mode-test-platform-improvements.md/**',
    ],
    rules: {
      'no-useless-escape': 'off',
    },
  },

  // snapshots in examples plus inline snapshots need to keep backtick
  {
    files: ['**/*.md/**', 'e2e/custom-inline-snapshot-matchers/__tests__/*'],
    rules: {
      quotes: [
        'error',
        'single',
        {allowTemplateLiterals: true, avoidEscape: true},
      ],
    },
  },

  {
    files: ['docs/**/*', 'website/**/*'],
    rules: {
      'no-redeclare': 'off',
      'import-x/order': 'off',
      'import-x/sort-keys': 'off',
      'no-restricted-globals': ['off'],
      'sort-keys': 'off',
    },
  },
  {
    files: ['examples/**/*', 'eslint.config.mjs', 'website/**/*'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['examples/angular/**/*.ts'],
    rules: {
      // Angular DI for some reason doesn't work with type imports
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {prefer: 'no-type-imports', disallowTypeAnnotations: false},
      ],
    },
  },
  {
    // These packages are consumed by webpack/browser bundles (see CHANGELOG #16167).
    // They must not use the `node:` protocol — it is not available in all bundler targets.
    files: [
      'packages/expect/src/**/*',
      'packages/expect-utils/src/**/*',
      'packages/jest-matcher-utils/src/**/*',
      'packages/jest-message-util/src/**/*',
      'packages/jest-pattern/src/**/*',
      'packages/jest-regex-util/src/**/*',
      'packages/jest-util/src/**/*',
    ],
    rules: {
      // Don't require the node: prefix (would break browser bundling).
      'unicorn/prefer-node-protocol': 'off',
      // Actively ban node: protocol imports in case a contributor adds one.
      'no-restricted-syntax': [
        'error',
        {
          message:
            'Use the bare module name (e.g. "path") instead of the "node:" protocol — this package must be browser-bundle compatible.',
          selector: 'ImportDeclaration[source.value=/^node:/]',
        },
      ],
    },
  },
  {
    // The core of @jest/source-map is platform-neutral: everything that
    // touches Node sits behind the `SourceMapFileReader` implemented in
    // nodeFileReader.ts.
    files: [
      'packages/jest-source-map/src/SourceMapCache.ts',
      'packages/jest-source-map/src/getCallsite.ts',
      'packages/jest-source-map/src/SourceMapSupport.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          message:
            'This module is platform-neutral — reach Node through the `SourceMapFileReader` implemented in nodeFileReader.ts.',
          selector: 'ImportDeclaration[source.value=/^node:|^graceful-fs$/]',
        },
      ],
    },
  },
  {
    files: ['packages/**/*.ts'],
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      'import-x/no-anonymous-default-export': [
        'error',
        {
          allowAnonymousClass: false,
          allowAnonymousFunction: false,
          allowArray: false,
          allowArrowFunction: false,
          allowCallExpression: false,
          allowLiteral: false,
          allowObject: true,
        },
      ],
    },
  },
  {
    files: ['**/__tests__/**', '**/__mocks__/**'],
    rules: {
      '@typescript-eslint/ban-ts-comment': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/class-literal-property-style': 'off',
    },
  },
  {
    files: [
      '**/__tests__/**',
      '**/__mocks__/**',
      'packages/jest-jasmine2/src/jasmine/**/*',
      'packages/expect/src/jasmineUtils.ts',
      '**/vendor/**/*',
    ],
    rules: {
      'preserve-caught-error': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/no-await-expression-member': 'off',
      'unicorn/prefer-spread': 'off',
      'unicorn/prefer-string-raw': 'off',
    },
  },
  {
    files: [
      'packages/jest-jasmine2/src/jasmine/**/*',
      'packages/expect-utils/src/jasmineUtils.ts',
    ],
    rules: {
      '@typescript-eslint/ban-types': 'off',
      '@eslint-community/eslint-comments/disable-enable-pair': 'off',
      '@eslint-community/eslint-comments/no-unlimited-disable': 'off',
      'prefer-rest-params': 'off',
      'prefer-spread': 'off',
      'sort-keys ': 'off',
    },
  },
  {
    files: [
      'e2e/error-on-deprecated/__tests__/*',
      'e2e/jasmine-async/__tests__/*',
    ],
    languageOptions: {
      globals: {
        fail: 'readonly',
        jasmine: 'readonly',
        pending: 'readonly',
      },
    },
  },
  {
    files: ['e2e/fake-timers-temporal/__tests__/*'],
    languageOptions: {
      globals: {Temporal: 'readonly'},
    },
  },
  {
    files: ['e2e/vmscript-coverage/package/vmscript.js'],
    rules: {
      'no-useless-assignment': 'off',
    },
  },
  {
    files: [
      'e2e/**',
      'website/**',
      '**/__benchmarks__/**',
      '**/__tests__/**',
      '**/__typetests__/**',
      '.eslintplugin/**',
    ],
    rules: {
      'import-x/no-extraneous-dependencies': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/error-message': 'off',
    },
  },
  {
    files: ['**/__typetests__/**'],
    rules: {
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-invalid-void-type': 'off',
      '@typescript-eslint/no-useless-constructor': 'off',
    },
  },
  {
    languageOptions: {globals: globals.node},
    files: ['**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
  },
  {
    files: [
      'scripts/*',
      'packages/*/__benchmarks__/test.js',
      'packages/create-jest/src/runCreate.ts',
    ],
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: [
      'e2e/**',
      'examples/**',
      'website/**',
      '**/__benchmarks__/**',
      '**/__mocks__/**',
      '**/__tests__/**',
      '**/__typetests__/**',
    ],
    rules: {
      '@typescript-eslint/no-extraneous-class': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'import-x/no-unresolved': 'off',
      'no-console': 'off',
      'no-unused-vars': 'off',
      'unicorn/no-anonymous-default-export': 'off',
    },
  },
  {
    // `graceful-fs` is CommonJS, which Node exposes as a default export. TypeScript checks it
    files: ['scripts/*.mts'],
    rules: {
      'import-x/default': 'off',
    },
  },
  {
    files: ['scripts/**/*'],
    rules: {
      'unicorn/no-anonymous-default-export': 'off',
    },
  },
  {
    files: ['packages/jest-mock/src/__tests__/**/*'],
    rules: {
      'unicorn/no-static-only-class': 'off',
    },
  },
  {
    files: ['**/*.mjs'],
    rules: {
      'unicorn/prefer-top-level-await': 'error',
    },
  },
  {
    files: [
      'e2e/expect-async-matcher/__tests__/failure.test.js',
      'e2e/expect-async-matcher/__tests__/success.test.js',
      'e2e/transform/babel-jest-async/__tests__/babelJest.test.js',
    ],
    rules: {
      'import-x/namespace': 'off',
      'import-x/default': 'off',
    },
  },
  {
    files: [
      'e2e/coverage-report/__mocks__/sumDependency.js',
      'e2e/require-main-after-create-require/empty.js',
      'packages/create-jest/src/__tests__/__fixtures__/**/*',
      'packages/jest-core/src/__tests__/**/*',
      'packages/jest-haste-map/src/__tests__/test_dotfiles_root/**/*',
      'packages/jest-reporters/src/__tests__/__fixtures__/**/*',
      'packages/jest-resolve/src/__mocks__/**/*',
    ],
    rules: {
      'unicorn/no-empty-file': 'off',
    },
  },
  {
    files: ['packages/expect/src/__tests__/*.test.js'],
    rules: {
      'unicorn/prefer-number-properties': 'off',
    },
  },
  // Instruction files for AI agents
  {
    files: ['**/CLAUDE.md/**', '.github/copilot-instructions.md/**'],
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
  globalIgnores([
    '!.*',
    '.claude/**',
    '**/coverage/**',
    '**/node_modules/**',
    'bin/',
    'packages/*/build/**',
    'packages/*/dist/**',
    'website/.docusaurus',
    'website/build',
    'website/node_modules',
    'website/i18n/*.js',
    'website/static',

    // Third-party script
    'packages/jest-diff/src/cleanupSemantic.ts',
    'e2e/native-esm/wasm-bindgen/index_bg.js',

    // Compiler output whose inline source map encodes its exact columns
    'e2e/source-map-not-transformed/lib/boom.js',

    // Written by the e2e tests that own them, and left behind by an
    // interrupted run
    'e2e/console-log-output-when-run-in-band/**',
    'e2e/coverage-threshold/**',
    'e2e/execute-tests-once-in-mpr/**',
    'e2e/jest-config-js/**',
    'e2e/jest-config-ts/**',
    'e2e/resolve-no-extensions-no-js/**',
    'e2e/timeouts/**',
    'e2e/timeouts-legacy/**',
    'e2e/ts-node-integration/**',
    'e2e/to-match-inline-snapshot/__tests__/**',
    'e2e/to-match-snapshot/__tests__/**',

    '**/.yarn',
    '**/.pnp.*',

    '**/*.snap',
    '**/*.json',

    // JS Syntax error
    '{docs,website/versioned_docs/version-*}/ECMAScriptModules.md',
    '{docs,website/versioned_docs/version-*}/JestObjectAPI.md',
    'packages/jest-runtime/src/__tests__/test_esm_sync_graph_root/syntax-error.mjs',
    // espree does not parse source phase imports yet
    'packages/jest-runtime/src/__tests__/test_esm_sync_graph_root/dynamic-source-phase.cjs',
    'packages/jest-runtime/src/__tests__/test_esm_sync_graph_root/dynamic-source-phase.mjs',
    'packages/jest-runtime/src/__tests__/test_esm_sync_graph_root/import-source-after-tla.mjs',
    'packages/jest-runtime/src/__tests__/test_esm_sync_graph_root/import-source-phase.mjs',

    // Bug? Uses TS syntax
    'e2e/babel-plugin-jest-hoist/__tests__/integration.test.js',
    'e2e/coverage-report/notRequiredInTestSuite.js',
    'e2e/expect-async-matcher/matchers.js',
    'e2e/explicit-resource-management/__tests__/index.js',
    'e2e/failures/__tests__/errorWithCause.test.js',
    'e2e/failures/__tests__/errorWithCauseInDescribe.test.js',
    'e2e/failures/macros.js',
    'e2e/global-setup/invalidSetupWithNamedExport.js',
    'e2e/global-setup/setup.js',
    'e2e/global-setup/setupWithDefaultExport.js',
    'e2e/global-teardown/invalidTeardownWithNamedExport.js',
    'e2e/global-teardown/teardownWithDefaultExport.js',
    'e2e/multi-project-babel/prj-1/index.js',
    'e2e/multi-project-babel/prj-2/index.js',
    'e2e/multi-project-babel/prj-3/src/index.js',
    'e2e/multi-project-babel/prj-4/src/index.js',
    'e2e/multi-project-babel/prj-5/src/index.js',
    'e2e/native-esm/__tests__/native-esm-import-assertions.test.js',
    'e2e/transform-linked-modules/ignored/symlink.js',
    'e2e/global-setup/setupWithDefaultExport.js',
    'e2e/global-setup/setupWithDefaultExport.js',
    'e2e/failures/macros.js',
    'e2e/transform/**/*',
    'examples/react-native/index.js',
  ]),
  {
    files: [
      'packages/expect/src/__tests__/**/*',
      'packages/expect-utils/src/__tests__/**/*',
      'packages/jest-get-type/src/__tests__/**/*',
      'packages/jest-matcher-utils/src/__tests__/**/*',
      'packages/pretty-format/src/__tests__/**/*',
    ],
    rules: {
      'unicorn/no-immediate-mutation': 'off',
      'unicorn/prefer-bigint-literals': 'off',
    },
  },
  {
    files: [
      'e2e/coverage-provider-v8/*/uncovered.{ts,js}',
      'e2e/babel-plugin-jest-hoist/__test_modules__/**/*',
    ],
    rules: {
      'unicorn/prefer-class-fields': 'off',
      'unicorn/require-module-specifiers': 'off',
    },
  },
  {
    files: [
      '**/__tests__/**',
      '**/__typetests__/**',
      '**/__benchmarks__/**',
      '**/__mocks__/**',
      '**/*.md/**',
      'e2e/**',
      'examples/**',
      'scripts/**',
    ],
    rules: {
      'regexp/no-super-linear-backtracking': 'off',
      'regexp/no-super-linear-move': 'off',
    },
  },
);

export default config;
