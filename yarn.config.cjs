/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// @ts-check
// See: https://yarnpkg.com/features/constraints

/** @type {import('@yarnpkg/types')} */
const {defineConfig} = require('@yarnpkg/types');

const EXCEPTIONS = new Set([
  // root needs to stay on 22.x
  '@types/node',
]);

/**
 * Breadth-first, so the returned path is the shortest cycle through `start`.
 *
 * @param {string} start
 * @param {Map<string, Array<string>>} dependenciesByWorkspace
 * @returns {Array<string> | null}
 */
function findShortestCycle(start, dependenciesByWorkspace) {
  const queue = [[start]];
  const visited = new Set();

  while (queue.length > 0) {
    const path = queue.shift();
    const dependencies = dependenciesByWorkspace.get(path.at(-1)) ?? [];
    for (const dependency of dependencies) {
      if (dependency === start) {
        return [...path, start];
      }
      if (visited.has(dependency)) {
        continue;
      }

      visited.add(dependency);
      queue.push([...path, dependency]);
    }
  }

  return null;
}

/**
 * Yarn leaves out the peer dependencies of a workspace that are also its
 * `devDependencies`, so read those of workspaces from the manifest.
 *
 * @param {import('@yarnpkg/types').Yarn.Constraints.Package | null} resolution
 * @returns {Array<string>}
 */
function getRequiredPeers(resolution) {
  if (!resolution) {
    return [];
  }
  if (!resolution.workspace) {
    return resolution.peerDependencies.keys().toArray();
  }

  const {peerDependencies = {}, peerDependenciesMeta = {}} =
    resolution.workspace.manifest;
  return Object.keys(peerDependencies).filter(
    peer => !peerDependenciesMeta[peer]?.optional,
  );
}

module.exports = defineConfig({
  async constraints({Yarn}) {
    const allNonPeerDeps = Yarn.dependencies().filter(
      d => d.type !== 'peerDependencies',
    );

    // 1. Enforce same dependency version across workspaces (with exceptions)
    for (const dependency of Yarn.dependencies()) {
      const {ident, type} = dependency;
      if (type === 'peerDependencies' || EXCEPTIONS.has(ident)) continue;
      const allDeps = allNonPeerDeps.filter(d => d.ident === ident);
      const uniqueRanges = [...new Set(allDeps.map(d => d.range))];
      if (uniqueRanges.length > 1) {
        for (const d of allDeps) {
          d.error(
            `Dependency \`${ident}\` should have the same version across all workspaces (found: ${uniqueRanges.join(', ')})`,
          );
        }
      }
    }

    // 2. Prevent dependency in both dependencies and devDependencies
    for (const workspace of Yarn.workspaces()) {
      const deps = workspace.manifest.dependencies;
      const devDeps = workspace.manifest.devDependencies;
      if (deps == null || devDeps == null) {
        continue;
      }
      for (const devDep of Object.keys(devDeps)) {
        if (deps[devDep]) {
          workspace.error(
            `Dependency \`${devDep}\` appears in both dependencies and devDependencies`,
          );
        }
      }
    }

    // 3. Enforce license field for public workspaces, remove for private
    for (const workspace of Yarn.workspaces()) {
      if (workspace.manifest.private === true) {
        workspace.unset('license');
      } else {
        workspace.set('license', 'MIT');
      }
    }

    // 4. Enforce repository field for public workspaces, remove for private
    for (const workspace of Yarn.workspaces()) {
      if (workspace.manifest.private === true) {
        workspace.unset('repository');
      } else {
        workspace.set(['repository', 'type'], 'git');
        workspace.set(
          ['repository', 'url'],
          'git+https://github.com/jestjs/jest.git',
        );
        workspace.set(['repository', 'directory'], workspace.cwd);
      }
    }

    // 5. Enforce publishConfig.access for public workspaces, remove for private
    for (const workspace of Yarn.workspaces()) {
      if (workspace.manifest.private === true) {
        workspace.unset('publishConfig');
      } else {
        workspace.set(['publishConfig', 'access'], 'public');
      }
    }

    // 6. Enforce engines.node for public workspaces
    for (const workspace of Yarn.workspaces()) {
      if (workspace.manifest.private !== true) {
        workspace.set(['engines', 'node'], '^22.22.2 || ^24.15.0 || >=26.0.0');
      }
    }

    // 7. Enforce main/types fields to start with ./
    for (const workspace of Yarn.workspaces()) {
      for (const field of ['main', 'types']) {
        const value = workspace.manifest[field];
        if (typeof value === 'string' && !value.startsWith('./')) {
          workspace.set(field, `./${value}`);
        }
      }
    }

    // 8. Prevent circular dependencies between workspaces, devDependencies included
    const workspaceNames = new Set(Yarn.workspaces().map(w => w.ident));
    const dependenciesByWorkspace = new Map(
      Yarn.workspaces().map(workspace => [
        workspace.ident,
        Yarn.dependencies({workspace})
          .map(d => d.ident)
          .filter(ident => workspaceNames.has(ident)),
      ]),
    );
    const reportedWorkspaces = new Set();
    for (const workspace of Yarn.workspaces()) {
      if (reportedWorkspaces.has(workspace.ident)) {
        continue;
      }
      const cycle = findShortestCycle(workspace.ident, dependenciesByWorkspace);
      if (!cycle) {
        continue;
      }

      for (const ident of cycle) {
        reportedWorkspaces.add(ident);
      }
      workspace.error(`Circular dependency: ${cycle.join(' -> ')}`);
    }

    // 9. Require packages to provide the peer dependencies of their dependencies
    for (const workspace of Yarn.workspaces()) {
      if (!workspace.cwd.startsWith('packages/')) {
        continue;
      }
      const providedToUsers = {
        ...workspace.manifest.dependencies,
        ...workspace.manifest.peerDependencies,
      };
      const dependencies = Yarn.dependencies({workspace});
      for (const {ident, resolution, type} of dependencies) {
        const isInstalledByUsers =
          type === 'dependencies' && !workspace.manifest.private;
        const requiredPeers = getRequiredPeers(resolution);
        for (const peer of requiredPeers) {
          if (peer === workspace.ident) {
            continue;
          }
          if (isInstalledByUsers && !(peer in providedToUsers)) {
            workspace.error(
              `\`${peer}\` must be in \`dependencies\` or \`peerDependencies\`, because it is a peer dependency of \`${ident}\``,
            );
          } else if (!workspace.pkg.dependencies.has(peer)) {
            workspace.error(
              `\`${peer}\` must be in \`dependencies\` or \`devDependencies\`, because it is a peer dependency of \`${ident}\`. Yarn does not count the \`peerDependencies\` of a workspace`,
            );
          }
        }
      }
    }
  },
});
