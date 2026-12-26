---
'@jest/console': major
'@jest/core': major
'@jest/create-cache-key-function': none
'@jest/diff-sequences': none
'@jest/environment': none
'@jest/environment-jsdom-abstract': none
'@jest/expect': none
'@jest/fake-timers': none
'@jest/reporters': none
'@jest/schemas': none
'@jest/snapshot-utils': none
'@jest/test-result': major
'@jest/test-sequencer': none
'@jest/transform': none
'@jest/types': none
babel-jest: none
babel-plugin-jest-hoist: none
expect: none
jest: none
jest-circus: none
jest-cli: none
jest-config: none
jest-diff: none
jest-docblock: none
jest-each: none
jest-environment-jsdom: none
jest-environment-node: none
jest-haste-map: none
jest-jasmine2: none
jest-leak-detector: none
jest-matcher-utils: major
jest-message-util: none
jest-mock: major
jest-phabricator: none
jest-resolve: none
jest-resolve-dependencies: none
jest-runner: none
jest-runtime: none
jest-snapshot: none
jest-util: none
jest-validate: major
jest-watcher: none
jest-worker: none
pretty-format: none
_:
  pr: 16604
---

Keep `export {};` in bundled type definitions, so internal declarations such as `TestScheduler` from `@jest/core` are no longer exposed as exports
