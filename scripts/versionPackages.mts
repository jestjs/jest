/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import changelogFunctions from '@changesets/changelog-github';
import {getCommitsThatAddFiles} from '@changesets/git';
import type {NewChangeset, ReleasePlan} from '@changesets/types';
import execa from 'execa';
import fs from 'graceful-fs';
import tempy from 'tempy';

const rootDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const changesetDirectory = path.join(rootDirectory, '.changeset');
const rootChangelog = path.join(rootDirectory, 'CHANGELOG.md');
const jestChangelog = path.join(rootDirectory, 'packages/jest/CHANGELOG.md');

interface PublicPackage {
  name: string;
  private?: boolean;
}

const publicPackages = fs
  .globSync('packages/*/package.json', {cwd: rootDirectory})
  .map((file): PublicPackage =>
    JSON.parse(fs.readFileSync(path.join(rootDirectory, file), 'utf8')),
  )
  .filter(packageJson => !packageJson.private);

function changeset(...args: Array<string>) {
  execa.sync('yarn', ['changeset', ...args], {
    cwd: rootDirectory,
    stdio: 'inherit',
  });
}

function readReleasePlan(): ReleasePlan {
  const planPath = tempy.file({extension: 'json'});
  changeset('status', '--output', planPath);
  return JSON.parse(fs.readFileSync(planPath, 'utf8'));
}

function getPublicReleases(plan: ReleasePlan) {
  return plan.releases.filter(
    ({name, type}) =>
      type !== 'none' && publicPackages.some(({name: other}) => other === name),
  );
}

function getReleasedPackages(entry: NewChangeset) {
  return entry.releases.filter(({type}) => type !== 'none');
}

function getPackagesLabel(entry: NewChangeset) {
  const names = getReleasedPackages(entry).map(({name}) => name);
  return names.length === publicPackages.length
    ? '*'
    : names.sort((a, b) => a.localeCompare(b)).join(', ');
}

async function createEntries(changesets: Array<NewChangeset>) {
  const [, formatterOptions] = JSON.parse(
    fs.readFileSync(path.join(changesetDirectory, 'config.json'), 'utf8'),
  ).changelog;
  const commits = await getCommitsThatAddFiles(
    changesets.map(({id}) => `.changeset/${id}.md`),
    {cwd: rootDirectory},
  );

  return Promise.all(
    changesets.map(async (entry, index) => {
      const types = getReleasedPackages(entry).map(({type}) => type);
      const breaking = types.includes('major') ? ' [**BREAKING**]' : '';
      const line = await changelogFunctions.getReleaseLine(
        {...entry, commit: commits[index]},
        types[0],
        formatterOptions,
      );
      return {
        line: line
          .trim()
          .replace(
            '- ',
            () => `- \`[${getPackagesLabel(entry)}]\`${breaking} `,
          ),
        section: types.every(type => type === 'patch') ? 'Fixes' : 'Features',
      };
    }),
  );
}

async function createChangelogSection(
  version: string,
  changesets: Array<NewChangeset>,
) {
  const entries = await createEntries(
    changesets.filter(entry => getReleasedPackages(entry).length > 0),
  );
  entries.sort((a, b) => a.line.localeCompare(b.line, 'en'));

  const renderedSections = ['Features', 'Fixes'].flatMap(section => {
    const lines = entries
      .filter(entry => entry.section === section)
      .map(({line}) => line);
    return lines.length > 0 ? [`### ${section}`, lines.join('\n')] : [];
  });

  return [`## ${version}`, ...renderedSections].join('\n\n');
}

let plan = readReleasePlan();
const [firstRelease] = getPublicReleases(plan);

if (firstRelease == null) {
  changeset('version');
} else {
  if (getPublicReleases(plan).every(({name}) => name !== 'jest')) {
    fs.writeFileSync(
      path.join(
        changesetDirectory,
        `release-jest-${firstRelease.newVersion}.md`,
      ),
      '---\njest: patch\n---\n\nRelease `jest` along with the other packages\n',
    );
    plan = readReleasePlan();
  }

  const newVersion = plan.releases.find(
    ({name}) => name === 'jest',
  )!.newVersion!;
  // `changeset version` deletes the changesets the links are looked up from
  const newSection = await createChangelogSection(newVersion, plan.changesets);
  changeset('version');

  const previousSections = fs.readFileSync(rootChangelog, 'utf8');
  fs.writeFileSync(rootChangelog, `${newSection}\n\n${previousSections}`);
  execa.sync('yarn', ['prettier', '--write', rootChangelog], {
    cwd: rootDirectory,
    stdio: 'inherit',
  });
  fs.copyFileSync(rootChangelog, jestChangelog);
}

// Dependencies that need the previous major of a Jest package no longer resolve to the workspace
execa.sync('yarn', ['install', '--no-immutable', '--mode=update-lockfile'], {
  cwd: rootDirectory,
  stdio: 'inherit',
});
