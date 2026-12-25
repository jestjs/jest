/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {Octokit, RequestError} from 'octokit';

const [tag, previousTag] = process.argv.slice(2);
if (tag == null || previousTag == null) {
  throw new Error(
    'Usage: GH_TOKEN=<token> node scripts/commentOnRelease.mts <tag> <previous tag>',
  );
}

const repository = {owner: 'jestjs', repo: 'jest'};
const closingReference =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:(?:jestjs\/jest)?#|https:\/\/github\.com\/jestjs\/jest\/issues\/)(\d+)\b/gi;

const {paginate, rest} = new Octokit({auth: process.env.GH_TOKEN});

async function getMergedPullRequests() {
  const commits = await paginate(
    'GET /repos/{owner}/{repo}/compare/{basehead}',
    {...repository, basehead: `${previousTag}...${tag}`, per_page: 100},
    ({data}) => data.commits,
  );
  const pullRequests = await Promise.all(
    commits.map(async ({sha}) => {
      const {data} = await rest.repos.listPullRequestsAssociatedWithCommit({
        ...repository,
        commit_sha: sha,
      });
      // A commit is also associated with open pull requests that contain it
      return data.filter(({merge_commit_sha}) => merge_commit_sha === sha);
    }),
  );
  return pullRequests.flat();
}

async function getClosedIssue(issueNumber: number) {
  try {
    const {data} = await rest.issues.get({
      ...repository,
      issue_number: issueNumber,
    });
    return data.state === 'closed' && data.pull_request == null ? [data] : [];
  } catch (error) {
    if (error instanceof RequestError && [404, 410].includes(error.status)) {
      console.log(`::warning::#${issueNumber} does not exist`);
      return [];
    }
    throw error;
  }
}

async function getReleasedThreads() {
  const pullRequests = await getMergedPullRequests();
  const issueNumbers = new Set(
    pullRequests.flatMap(({body}) =>
      Array.from((body ?? '').matchAll(closingReference), ([, issueNumber]) =>
        Number(issueNumber),
      ),
    ),
  );
  const issues = await Promise.all([...issueNumbers].map(getClosedIssue));
  return [...pullRequests, ...issues.flat()];
}

const {data: release} = await rest.repos.getReleaseByTag({...repository, tag});

const commentsSinceRelease = await paginate(rest.issues.listCommentsForRepo, {
  ...repository,
  per_page: 100,
  since: release.published_at ?? release.created_at,
});
const commentedThreads = new Set(
  commentsSinceRelease
    .filter(({body}) => body?.trim() === release.html_url)
    .map(({issue_url}) => Number(issue_url.split('/').at(-1))),
);

const releasedThreads = await getReleasedThreads();
const threads = releasedThreads.filter(
  ({number}) => !commentedThreads.has(number),
);
console.log(`Commenting on ${threads.length} pull requests and issues`);

for (const {locked, number} of threads) {
  try {
    await rest.issues.createComment({
      ...repository,
      body: release.html_url,
      issue_number: number,
    });
    console.log(`Commented on #${number}`);
  } catch (error) {
    if (locked) {
      console.log(`::warning::Could not comment on #${number}: it is locked`);
    } else {
      console.log(`::error::Could not comment on #${number}: ${error}`);
      process.exitCode = 1;
    }
  }
}
