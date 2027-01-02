/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import slash from 'slash';
import type {Config} from '@jest/types';
import type {MockMetadata, ModuleMocker} from 'jest-mock';
import Resolver from 'jest-resolve';
import type {ModuleRegistries} from './ModuleRegistries';
import type {Resolution} from './Resolution';
import {decodeRelativeSpecifier} from './decodeRelativeSpecifier';

const NODE_MODULES = `${path.sep}node_modules${path.sep}`;

const unmockRegExpCache = new WeakMap<Config.ProjectConfig, RegExp>();

const transitiveCacheKey = (from: string, moduleID: string) =>
  `${from}\0${moduleID}`;

export type MockDecision = {shouldMock: boolean; moduleID: string};

// Spellings that serialize to one data URL are one module in the loader
// (which keys by `new URL(...).href`), so the mock decision and its ID must
// canonicalize the same way. Unparseable URIs stay raw - the loader's own
// Invalid URL error surfaces later.
function canonicalizeDataUri(moduleName: string): string {
  if (!moduleName.startsWith('data:')) return moduleName;
  try {
    return new URL(moduleName).href;
  } catch {
    return moduleName;
  }
}

// The form an `import` of the same specifier is looked up under.
function canonicalizeImportSpecifier(moduleName: string): string {
  return decodeRelativeSpecifier(canonicalizeDataUri(moduleName));
}

const MODULE_NAME_MAPPER_DOCS =
  'See https://jestjs.io/docs/configuration#modulenamemapper-objectstring-string--arraystring';

type FixedMapping = NonNullable<ReturnType<Resolution['getFixedMapping']>>;

const OMITTED_PATH_END = /^(?:[/\\]index)?(?:\.[^./\\]+)?$/;

const isPathOfFile = (requestedPath: string, file: string): boolean =>
  file.startsWith(requestedPath) &&
  OMITTED_PATH_END.test(file.slice(requestedPath.length));

const isPathSpecifier = (moduleName: string): boolean =>
  moduleName.startsWith('.') || path.isAbsolute(moduleName);

const NO_MOCK: MockDecision = Object.freeze({moduleID: '', shouldMock: false});

export class MockState {
  private readonly resolution: Resolution;
  private readonly rootDir: string;
  private readonly unmockList: RegExp | undefined;
  private readonly warn: (message: string) => void;

  private shouldAutoMock: boolean;

  private readonly explicitCjsMock = new Map<string, boolean>();
  private readonly explicitEsmMock = new Map<string, boolean>();

  private readonly cjsFactories = new Map<string, () => unknown>();
  private readonly esmFactories = new Map<
    string,
    () => Promise<unknown> | unknown
  >();

  private readonly virtualCjsMocks = new Map<string, boolean>();
  private readonly virtualEsmMocks = new Map<string, boolean>();

  // Module ID to the name it was mocked under, for names that share the ID with
  // everything else their `moduleNameMapper` entry matches.
  private readonly sharedMockNames = new Map<string, string>();
  // Requested-path mock ID to the name it was mocked under.
  private readonly pathMockNames = new Map<string, string>();
  private readonly warnedMocks = new Set<string>();
  private readonly warnedAliases = new Set<string>();
  // Module ID of a mapped file to the requested-path IDs unmocked with it.
  private readonly unmockedPaths = new Map<string, Set<string>>();

  private readonly shouldMockCache = new Map<string, boolean>();
  private readonly shouldUnmockTransitiveDepsCache = new Map<string, boolean>();
  private readonly transitiveShouldMock = new Map<string, boolean>();

  private readonly mockMetaDataCache = new Map<string, MockMetadata<unknown>>();

  private readonly onGenerateMockCallbacks = new Set<
    (moduleName: string, moduleMock: unknown) => unknown
  >();

  constructor(
    resolution: Resolution,
    config: Config.ProjectConfig,
    warn: (message: string) => void,
  ) {
    this.resolution = resolution;
    this.warn = warn;
    this.rootDir = config.rootDir;
    this.shouldAutoMock = config.automock;

    let unmock = unmockRegExpCache.get(config);
    if (!unmock && config.unmockedModulePathPatterns) {
      unmock = new RegExp(config.unmockedModulePathPatterns.join('|'));
      unmockRegExpCache.set(config, unmock);
    }
    this.unmockList = unmock;
  }

  shouldMockCjs(from: string, moduleName: string): MockDecision {
    if (this.noMockCanApply(this.explicitCjsMock)) {
      return NO_MOCK;
    }

    const moduleID = this.getCjsModuleId(from, moduleName);
    const shouldMock = this.decideSync(from, moduleName, moduleID, 'cjs');
    this.warnIfMockIsAmbiguous(this.explicitCjsMock, moduleID, moduleName);
    return {moduleID, shouldMock};
  }

  shouldMockEsmSync(from: string, moduleName: string): MockDecision {
    if (this.noMockCanApply(this.explicitEsmMock)) {
      return NO_MOCK;
    }

    moduleName = canonicalizeDataUri(moduleName);
    const moduleID = this.getEsmModuleId(from, moduleName);
    const shouldMock = this.decideSync(from, moduleName, moduleID, 'esm');
    this.warnIfMockIsAmbiguous(this.explicitEsmMock, moduleID, moduleName);
    return {moduleID, shouldMock};
  }

  async shouldMockEsmAsync(
    from: string,
    moduleName: string,
  ): Promise<MockDecision> {
    if (this.noMockCanApply(this.explicitEsmMock)) {
      return NO_MOCK;
    }

    moduleName = canonicalizeDataUri(moduleName);
    let moduleID = this.findRequestedPathMock(
      this.explicitEsmMock,
      from,
      moduleName,
    );
    moduleID ??= await this.resolution.getEsmModuleIdAsync(
      this.virtualEsmMocks,
      from,
      moduleName,
    );
    const shouldMock = await this.decideEsmAsync(from, moduleName, moduleID);
    this.warnIfMockIsAmbiguous(this.explicitEsmMock, moduleID, moduleName);
    return {moduleID, shouldMock};
  }

  // Deriving a module ID resolves the specifier and runs every
  // `moduleNameMapper` pattern, so the decision skips it when neither an
  // explicit mock nor automocking can make the answer anything but false.
  // Callers read `moduleID` only when `shouldMock` is true.
  private noMockCanApply(explicitMocks: Map<string, boolean>): boolean {
    return !this.shouldAutoMock && explicitMocks.size === 0;
  }

  private async decideEsmAsync(
    from: string,
    moduleName: string,
    moduleID: string,
  ): Promise<boolean> {
    const explicit = this.explicitEsmMock.get(moduleID);
    if (explicit !== undefined) return explicit;

    if (!this.shouldAutoMock || this.resolution.isCoreModule(moduleName)) {
      return false;
    }

    const key = transitiveCacheKey(from, moduleID);
    if (this.shouldUnmockTransitiveDepsCache.get(key)) {
      return false;
    }

    const cached = this.shouldMockCache.get(moduleID);
    if (cached !== undefined) return cached;

    // A data: URI is its own module - the filesystem resolver cannot
    // resolve it, but the automock decision applies like any other ESM.
    if (moduleName.startsWith('data:')) {
      return this.applyEsmDataUriDecision(from, moduleName, moduleID);
    }

    let modulePath: string;
    try {
      modulePath = await this.resolution.resolveEsmAsync(from, moduleName);
    } catch (error) {
      const manualMock = await this.resolution.getEsmMockModuleAsync(
        from,
        moduleName,
      );
      if (manualMock) {
        this.shouldMockCache.set(moduleID, true);
        return true;
      }
      throw error;
    }

    if (this.unmockList?.test(modulePath)) {
      this.shouldMockCache.set(moduleID, false);
      return false;
    }

    const currentModuleID = await this.resolution.getEsmModuleIdAsync(
      this.virtualEsmMocks,
      from,
    );
    return this.applyTransitive(
      moduleID,
      currentModuleID,
      modulePath,
      from,
      key,
      this.explicitEsmMock,
    );
  }

  private decideSync(
    from: string,
    moduleName: string,
    moduleID: string,
    mode: 'cjs' | 'esm',
  ): boolean {
    const explicitMap =
      mode === 'cjs' ? this.explicitCjsMock : this.explicitEsmMock;
    const explicit = explicitMap.get(moduleID);
    if (explicit !== undefined) return explicit;

    if (!this.shouldAutoMock || this.resolution.isCoreModule(moduleName)) {
      return false;
    }

    const key = transitiveCacheKey(from, moduleID);
    if (this.shouldUnmockTransitiveDepsCache.get(key)) {
      return false;
    }

    const cached = this.shouldMockCache.get(moduleID);
    if (cached !== undefined) return cached;

    if (mode === 'esm' && moduleName.startsWith('data:')) {
      return this.applyEsmDataUriDecision(from, moduleName, moduleID);
    }

    let modulePath: string;
    try {
      modulePath =
        mode === 'cjs'
          ? this.resolution.resolveCjs(from, moduleName)
          : this.resolution.resolveEsm(from, moduleName);
    } catch (error) {
      const manualMock =
        mode === 'cjs'
          ? this.resolution.getCjsMockModule(from, moduleName)
          : this.resolution.getEsmMockModule(from, moduleName);
      if (manualMock) {
        this.shouldMockCache.set(moduleID, true);
        return true;
      }
      throw error;
    }

    if (this.unmockList?.test(modulePath)) {
      this.shouldMockCache.set(moduleID, false);
      return false;
    }

    const currentModuleID =
      mode === 'cjs'
        ? this.resolution.getCjsModuleId(this.virtualCjsMocks, from)
        : this.resolution.getEsmModuleId(this.virtualEsmMocks, from);

    return this.applyTransitive(
      moduleID,
      currentModuleID,
      modulePath,
      from,
      key,
      explicitMap,
    );
  }

  // The URI stands in for the module path: the unmock list can match it,
  // and the transitive rules see a location that is never in node_modules.
  private applyEsmDataUriDecision(
    from: string,
    dataUri: string,
    moduleID: string,
  ): boolean {
    if (this.unmockList?.test(dataUri)) {
      this.shouldMockCache.set(moduleID, false);
      return false;
    }
    const currentModuleID = this.resolution.getEsmModuleId(
      this.virtualEsmMocks,
      from,
    );
    return this.applyTransitive(
      moduleID,
      currentModuleID,
      dataUri,
      from,
      transitiveCacheKey(from, moduleID),
      this.explicitEsmMock,
    );
  }

  private applyTransitive(
    moduleID: string,
    currentModuleID: string,
    modulePath: string,
    from: string,
    key: string,
    explicitMap: Map<string, boolean>,
  ): boolean {
    if (
      this.transitiveShouldMock.get(currentModuleID) === false ||
      (from.includes(NODE_MODULES) &&
        modulePath.includes(NODE_MODULES) &&
        ((this.unmockList && this.unmockList.test(from)) ||
          explicitMap.get(currentModuleID) === false))
    ) {
      this.transitiveShouldMock.set(moduleID, false);
      this.shouldUnmockTransitiveDepsCache.set(key, true);
      return false;
    }
    this.shouldMockCache.set(moduleID, true);
    return true;
  }

  // Tells paths mapped to one file apart by the path as requested. Other names
  // get no such ID, since they may be aliases of one module.
  private getRequestedPathMockId(
    from: string,
    moduleName: string,
  ): string | null {
    if (!isPathSpecifier(moduleName)) return null;
    const mapping = this.resolution.getFixedMapping(moduleName);
    if (!mapping) return null;

    // Unlike `path.normalize`, this drops a trailing slash.
    const requestedPath = path.resolve(
      this.resolution.getModulePath(from, moduleName),
    );
    return this.isMappedFile(from, moduleName, requestedPath, mapping)
      ? null
      : `mapped${path.delimiter}${requestedPath}`;
  }

  private isMappedFile(
    from: string,
    moduleName: string,
    requestedPath: string,
    mapping: FixedMapping,
  ): boolean {
    const targets = [mapping.moduleName]
      .flat()
      .map(target => path.normalize(target));
    if (targets.some(target => isPathOfFile(requestedPath, target)))
      return true;
    if (targets.every(target => !requestedPath.startsWith(target)))
      return false;

    // The target can also leave out the extension or the `index` file.
    const mappedFile = this.resolution.resolveCjsStub(from, moduleName);
    return mappedFile !== null && isPathOfFile(requestedPath, mappedFile);
  }

  private findRequestedPathMock(
    explicitMocks: Map<string, boolean>,
    from: string,
    moduleName: string | undefined,
  ): string | null {
    if (!moduleName || explicitMocks.size === 0) return null;
    const mockID = this.getRequestedPathMockId(from, moduleName);
    return mockID !== null && explicitMocks.has(mockID) ? mockID : null;
  }

  findRequestedPathCjsMock(from: string, moduleName: string): string | null {
    return this.findRequestedPathMock(this.explicitCjsMock, from, moduleName);
  }

  hasRequestedPathEsmMock(from: string, moduleName: string): boolean {
    return (
      this.findRequestedPathMock(this.explicitEsmMock, from, moduleName) !==
      null
    );
  }

  private warnIfMockIsAmbiguous(
    explicitMocks: Map<string, boolean>,
    moduleID: string,
    moduleName: string,
  ): void {
    const isMocked = explicitMocks.get(moduleID);
    if (isMocked === true) {
      this.warnIfMockIsShared(moduleID, moduleName);
    } else if (isMocked === undefined) {
      this.warnIfPathMockIsMissed(explicitMocks, moduleName);
    }
  }

  private warnIfPathMockIsMissed(
    explicitMocks: Map<string, boolean>,
    moduleName: string,
  ): void {
    if (
      this.pathMockNames.size === 0 ||
      isPathSpecifier(moduleName) ||
      this.warnedAliases.has(moduleName)
    ) {
      return;
    }
    const mapping = this.resolution.getFixedMapping(moduleName);
    if (!mapping) return;

    const target = this.formatMappingTarget(mapping);
    const missedMocks = [...this.pathMockNames]
      .filter(([mockID, mockedName]) => {
        const mockedMapping = this.resolution.getFixedMapping(mockedName);
        return (
          explicitMocks.get(mockID) === true &&
          path.basename(mockedName) === path.basename(moduleName) &&
          mockedMapping !== null &&
          this.formatMappingTarget(mockedMapping) === target
        );
      })
      .map(([, mockedName]) => `  - '${mockedName}'`);
    if (missedMocks.length === 0) return;

    this.warnedAliases.add(moduleName);
    this.warn(
      `'${moduleName}' does not use the mocks of these paths, although they have the same file name and \`moduleNameMapper\` maps them all to '${target}':\n` +
        `${missedMocks.join('\n')}\n\n` +
        `If one of them is the same file as '${moduleName}', mock '${moduleName}' instead.\n${
          MODULE_NAME_MAPPER_DOCS
        }`,
    );
  }

  private formatMappingTarget(mapping: FixedMapping): string {
    return [mapping.moduleName]
      .flat()
      .map(name => slash(name).replace(slash(this.rootDir), '<rootDir>'))
      .join(', ');
  }

  private trackSharedMock(
    explicitMocks: Map<string, boolean>,
    moduleID: string,
    moduleName: string,
  ): void {
    // The latest call wins, so this mock applies to paths unmocked before it.
    const unmockedPaths = this.unmockedPaths.get(moduleID) ?? [];
    for (const requestedPathID of unmockedPaths) {
      if (explicitMocks.get(requestedPathID) === false) {
        explicitMocks.delete(requestedPathID);
      }
    }
    this.unmockedPaths.delete(moduleID);

    this.warnIfMockIsShared(moduleID, moduleName);
    if (this.resolution.getFixedMapping(moduleName)) {
      this.sharedMockNames.set(moduleID, moduleName);
    } else {
      this.sharedMockNames.delete(moduleID);
    }
  }

  private warnIfMockIsShared(moduleID: string, moduleName: string): void {
    const mockedName = this.sharedMockNames.get(moduleID);
    if (
      mockedName === undefined ||
      mockedName === moduleName ||
      this.warnedMocks.has(moduleID)
    ) {
      return;
    }

    const mapping = this.resolution.getFixedMapping(moduleName);
    if (!mapping || mapping !== this.resolution.getFixedMapping(mockedName)) {
      return;
    }

    // `@/logo.png` and `../logo.png` are likely one file, reached through an
    // alias and by path.
    if (
      isPathSpecifier(moduleName) &&
      path.basename(moduleName) === path.basename(mockedName)
    ) {
      return;
    }

    this.warnedMocks.add(moduleID);
    this.warn(
      `The mock of '${mockedName}' also applies to '${moduleName}', because \`moduleNameMapper\` maps both to '${this.formatMappingTarget(mapping)}' with the pattern '${mapping.regex.source}'.\n\n` +
        'To mock them separately, pass a factory and `{virtual: true}` for each mock. ' +
        `If both names are the same module, give each name its own \`moduleNameMapper\` entry.\n${
          MODULE_NAME_MAPPER_DOCS
        }`,
    );
  }

  // ---- explicit registration ----

  setMock(
    from: string,
    moduleName: string,
    factory: () => unknown,
    options?: {virtual?: boolean},
  ): void {
    if (options?.virtual) {
      const mockPath = this.resolution.getModulePath(from, moduleName);
      this.virtualCjsMocks.set(mockPath, true);
    }
    const moduleID = this.getModuleIdForMockRegistration(
      from,
      moduleName,
      'cjs',
    );
    this.explicitCjsMock.set(moduleID, true);
    this.cjsFactories.set(moduleID, factory);
  }

  setModuleMock(
    from: string,
    moduleName: string,
    factory: () => Promise<unknown> | unknown,
    options?: {virtual?: boolean},
  ): void {
    moduleName = canonicalizeImportSpecifier(moduleName);
    if (options?.virtual) {
      const mockPath = this.resolution.getModulePath(from, moduleName);
      this.virtualEsmMocks.set(mockPath, true);
    }
    const moduleID = this.getModuleIdForMockRegistration(
      from,
      moduleName,
      'esm',
    );
    this.explicitEsmMock.set(moduleID, true);
    this.esmFactories.set(moduleID, factory);
  }

  // Registering a factory mock resolves the mocked name, so mocking a module
  // that does not exist on disk fails right here with a bare
  // "Cannot find module" - point at the `virtual` option, which is the
  // supported way to mock such a module.
  private getModuleIdForMockRegistration(
    from: string,
    moduleName: string,
    mode: 'cjs' | 'esm',
  ): string {
    let sharedID: string;
    try {
      sharedID =
        mode === 'cjs'
          ? this.resolution.getCjsModuleId(
              this.virtualCjsMocks,
              from,
              moduleName,
            )
          : this.resolution.getEsmModuleId(
              this.virtualEsmMocks,
              from,
              moduleName,
            );
    } catch (error) {
      const moduleNotFound = Resolver.tryCastModuleNotFoundError(error);
      if (moduleNotFound) {
        moduleNotFound.hint =
          '\n\nTo mock a module that does not exist on disk, pass `{virtual: true}` in the mock options. See https://jestjs.io/docs/jest-object#jestmockmodulename-factory-options';
        moduleNotFound.buildMessage(this.rootDir);
      }
      throw error;
    }

    const requestedPathID = this.getRequestedPathMockId(from, moduleName);
    if (requestedPathID !== null) {
      this.pathMockNames.set(requestedPathID, moduleName);
      return requestedPathID;
    }

    this.trackSharedMock(
      mode === 'cjs' ? this.explicitCjsMock : this.explicitEsmMock,
      sharedID,
      moduleName,
    );
    return sharedID;
  }

  // The mapped file looks up its own dependencies by the shared ID, so that ID
  // is unmocked together with the requested path.
  private unmock(
    explicitMocks: Map<string, boolean>,
    sharedID: string,
    from: string,
    moduleName: string,
  ): string {
    explicitMocks.set(sharedID, false);
    this.sharedMockNames.delete(sharedID);

    const requestedPathID = this.getRequestedPathMockId(from, moduleName);
    if (requestedPathID === null) return sharedID;
    explicitMocks.set(requestedPathID, false);
    const unmockedPaths = this.unmockedPaths.get(sharedID) ?? new Set();
    this.unmockedPaths.set(sharedID, unmockedPaths.add(requestedPathID));
    return requestedPathID;
  }

  disableAutomock(): void {
    this.shouldAutoMock = false;
  }

  enableAutomock(): void {
    this.shouldAutoMock = true;
  }

  unmockCjs(from: string, moduleName: string): void {
    const moduleID = this.resolution.getCjsModuleId(
      this.virtualCjsMocks,
      from,
      moduleName,
    );
    this.unmock(this.explicitCjsMock, moduleID, from, moduleName);
  }

  unmockEsm(from: string, moduleName: string): void {
    moduleName = canonicalizeImportSpecifier(moduleName);
    const moduleID = this.resolution.getEsmModuleId(
      this.virtualEsmMocks,
      from,
      moduleName,
    );
    this.unmock(this.explicitEsmMock, moduleID, from, moduleName);
  }

  deepUnmock(from: string, moduleName: string): void {
    const moduleID = this.resolution.getCjsModuleId(
      this.virtualCjsMocks,
      from,
      moduleName,
    );
    const unmockedID = this.unmock(
      this.explicitCjsMock,
      moduleID,
      from,
      moduleName,
    );
    this.transitiveShouldMock.set(moduleID, false);
    this.transitiveShouldMock.set(unmockedID, false);
  }

  markExplicitCjsMock(from: string, moduleName: string): void {
    const sharedID = this.resolution.getCjsModuleId(
      this.virtualCjsMocks,
      from,
      moduleName,
    );
    const requestedPathID = this.getRequestedPathMockId(from, moduleName);
    if (requestedPathID === null) {
      this.trackSharedMock(this.explicitCjsMock, sharedID, moduleName);
    } else {
      this.pathMockNames.set(requestedPathID, moduleName);
    }
    this.explicitCjsMock.set(requestedPathID ?? sharedID, true);
  }

  addOnGenerateMock<T>(
    callback: (moduleName: string, moduleMock: T) => T,
  ): void {
    this.onGenerateMockCallbacks.add(
      callback as (moduleName: string, moduleMock: unknown) => unknown,
    );
  }

  getCjsModuleId(from: string, moduleName?: string): string {
    const requestedPathID =
      moduleName && this.resolution.isResolvedForCjs(from, moduleName)
        ? null
        : this.findRequestedPathMock(this.explicitCjsMock, from, moduleName);
    return (
      requestedPathID ??
      this.resolution.getCjsModuleId(this.virtualCjsMocks, from, moduleName)
    );
  }

  getEsmModuleId(from: string, moduleName?: string): string {
    return (
      this.findRequestedPathMock(this.explicitEsmMock, from, moduleName) ??
      this.resolution.getEsmModuleId(this.virtualEsmMocks, from, moduleName)
    );
  }

  isExplicitlyUnmocked(moduleID: string): boolean {
    return this.explicitCjsMock.get(moduleID) === false;
  }

  isTransitivelyUnmocked(moduleID: string): boolean {
    return this.transitiveShouldMock.get(moduleID) === false;
  }

  getCjsFactory(moduleID: string): (() => unknown) | undefined {
    return this.cjsFactories.get(moduleID);
  }

  getEsmFactory(
    moduleID: string,
  ): (() => Promise<unknown> | unknown) | undefined {
    return this.esmFactories.get(moduleID);
  }

  markTransitive(moduleID: string, value: boolean): void {
    this.transitiveShouldMock.set(moduleID, value);
  }

  hasMockMetadata(modulePath: string): boolean {
    return this.mockMetaDataCache.has(modulePath);
  }
  getMockMetadata(modulePath: string): MockMetadata<unknown> | undefined {
    return this.mockMetaDataCache.get(modulePath);
  }
  setMockMetadata(modulePath: string, metadata: MockMetadata<unknown>): void {
    this.mockMetaDataCache.set(modulePath, metadata);
  }
  deleteMockMetadata(modulePath: string): void {
    this.mockMetaDataCache.delete(modulePath);
  }

  notifyMockGenerated<T>(moduleName: string, moduleMock: T): T {
    let result: unknown = moduleMock;
    for (const callback of this.onGenerateMockCallbacks) {
      result = callback(moduleName, result);
    }
    return result as T;
  }

  // `resetModules` does not touch mock state - explicit mocks, factories, and
  // virtual marks survive a reset. Only `teardown` drops everything.
  clear(): void {
    this.cjsFactories.clear();
    this.esmFactories.clear();
    this.mockMetaDataCache.clear();
    this.shouldMockCache.clear();
    this.shouldUnmockTransitiveDepsCache.clear();
    this.explicitCjsMock.clear();
    this.explicitEsmMock.clear();
    this.transitiveShouldMock.clear();
    this.virtualCjsMocks.clear();
    this.virtualEsmMocks.clear();
    this.sharedMockNames.clear();
    this.pathMockNames.clear();
    this.warnedMocks.clear();
    this.warnedAliases.clear();
    this.unmockedPaths.clear();
    this.onGenerateMockCallbacks.clear();
  }
}

export interface GenerateMockOptions {
  resolution: Resolution;
  mockState: MockState;
  moduleMocker: ModuleMocker;
  registries: ModuleRegistries;
  // The real-module require used to populate metadata. Wired to
  // `CjsLoader.requireModule` at construction time. Wraps in scratch
  // registries to avoid polluting the real module/mock caches.
  requireModule: (from: string, moduleName: string) => unknown;
}

export function generateMock<T>(
  from: string,
  moduleName: string,
  options: GenerateMockOptions,
): T {
  const {resolution, mockState, moduleMocker, registries, requireModule} =
    options;

  const modulePath =
    resolution.resolveCjsStub(from, moduleName) ||
    resolution.resolveCjs(from, moduleName);

  if (!mockState.hasMockMetadata(modulePath)) {
    // This allows us to handle circular dependencies while generating an
    // automock
    mockState.setMockMetadata(modulePath, moduleMocker.getMetadata({}) || {});

    // In order to avoid it being possible for automocking to potentially
    // cause side-effects within the module environment, we need to execute
    // the module in isolation. This could cause issues if the module being
    // mocked has calls into side-effectful APIs on another module.
    const moduleExports = registries.withScratchRegistries(() =>
      requireModule(from, moduleName),
    );

    const mockMetadata = moduleMocker.getMetadata(moduleExports);
    if (mockMetadata == null) {
      throw new Error(
        `Failed to get mock metadata: ${modulePath}\n\n` +
          'See: https://jestjs.io/docs/manual-mocks#content',
      );
    }
    mockState.setMockMetadata(modulePath, mockMetadata);
  }

  const moduleMock = moduleMocker.generateFromMetadata<T>(
    mockState.getMockMetadata(modulePath)! as MockMetadata<T>,
  );
  return mockState.notifyMockGenerated(modulePath, moduleMock);
}
