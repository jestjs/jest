/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {getChangedPackagesSinceRef} from '@changesets/git';
import {readChangesets} from '@changesets/read';
import type {NewChangeset} from '@changesets/types';
import execa from 'execa';
import fs from 'graceful-fs';

const rootDirectory = path.resolve(import.meta.dirname, '..');
const changesetDirectory = path.join(rootDirectory, '.changeset');
const baseRef = process.argv[2] ?? 'origin/main';

const status = execa.sync(
  'yarn',
  ['changeset', 'status', '--allow-no-changes', '--since', baseRef],
  {cwd: rootDirectory, reject: false},
);
if (status.failed) {
  console.error(`${status.stdout}\n${status.stderr}`);
  process.exit(1);
}

const {changedFilePatterns} = JSON.parse(
  fs.readFileSync(path.join(changesetDirectory, 'config.json'), 'utf8'),
);
const getChangedPackages = async (patterns: Array<string>) => {
  const packages = await getChangedPackagesSinceRef({
    changedFilePatterns: patterns,
    cwd: rootDirectory,
    ref: baseRef,
  });
  return packages.filter(({packageJson}) => !packageJson.private);
};

const git = (...args: Array<string>) =>
  execa.sync('git', args, {cwd: rootDirectory, reject: false});
const withoutDevDependencies = (manifest: string) =>
  JSON.stringify({...JSON.parse(manifest), devDependencies: undefined});

function onlyDevDependenciesChanged(directory: string) {
  const mergeBase = git('merge-base', baseRef, 'HEAD').stdout;
  const oldManifest = git(
    'show',
    `${mergeBase}:packages/${path.basename(directory)}/package.json`,
  );
  const newManifest = fs.readFileSync(
    path.join(directory, 'package.json'),
    'utf8',
  );
  return (
    // A new package has no old manifest
    !oldManifest.failed &&
    // The order matters, since Node uses the first condition in `exports` that matches
    withoutDevDependencies(oldManifest.stdout) ===
      withoutDevDependencies(newManifest)
  );
}

function hasInvalidSettings({metadata = {}}: NewChangeset) {
  const {author = '', commit = '', pr = 0} = metadata;
  return (
    !Number.isSafeInteger(pr) ||
    typeof commit !== 'string' ||
    [author].flat().some(name => typeof name !== 'string')
  );
}

const changesets = await readChangesets(rootDirectory, baseRef);
const packagesWithChangedFiles = await getChangedPackages([
  ...changedFilePatterns,
  '!package.json',
  '!.npmignore',
]);
const packagesWithChangedNpmignore = await getChangedPackages(['.npmignore']);
const changedPackages = await getChangedPackages(changedFilePatterns);
// Released changesets stay in `pre` until the stable release
const newChangesets = changesets.filter(({id}) => !id.startsWith('pre/'));
const hasNoChangeset = (name: string) =>
  newChangesets.every(({releases}) =>
    releases.every(release => release.name !== name),
  );
const packagesWithoutChangeset = changedPackages
  .filter(
    ({dir}) =>
      packagesWithChangedFiles.some(other => other.dir === dir) ||
      !onlyDevDependenciesChanged(dir),
  )
  .map(({packageJson}) => packageJson.name)
  .filter(hasNoChangeset);
const npmignoresWithoutChangeset = packagesWithChangedNpmignore
  .filter(
    ({packageJson}) =>
      hasNoChangeset(packageJson.name) &&
      !packagesWithoutChangeset.includes(packageJson.name),
  )
  .map(({dir}) => path.join(path.relative(rootDirectory, dir), '.npmignore'));

const errors = [
  ...changesets
    .filter(({releases}) => releases.length === 0)
    .map(({id}) => `.changeset/${id}.md does not name any package`),
  ...changesets
    .filter(hasInvalidSettings)
    .map(
      ({id}) =>
        `.changeset/${id}.md must have a number as \`pr\`, and text as \`author\` and \`commit\``,
    ),
  // `changeset version` would overwrite the released one
  ...changesets
    .filter(({id}) =>
      fs.existsSync(path.join(changesetDirectory, 'pre', `${id}.md`)),
    )
    .map(({id}) => `.changeset/${id}.md has the name of a released changeset`),
  ...packagesWithoutChangeset.map(
    name => `${name} has changes, but no changeset mentions it`,
  ),
];

for (const npmignore of npmignoresWithoutChangeset) {
  const message = `${npmignore} changed, but no changeset mentions its package. Add one if the change alters the published files.`;
  console.warn(
    process.env.GITHUB_ACTIONS
      ? `::warning file=${npmignore}::${message}`
      : message,
  );
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  console.error(
    '\nRun `yarn changeset` to describe your changes, and `git add` the file. If one of the packages does not need a release, add it to the file by hand with the bump type `none`.',
  );
  process.exitCode = 1;
}
