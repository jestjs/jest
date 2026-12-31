# How to Contribute

## Code of Conduct

Jest has adopted the OpenJS Code of Conduct that we expect project participants to adhere to. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Open Development

All work on Jest happens directly on [GitHub](/). Both core team members and external contributors send pull requests which go through the same review process.

### `main` is unsafe

We will do our best to keep `main` in good shape, with tests passing at all times. But in order to move fast, we will make API changes that your application might not be compatible with. We will do our best to communicate these changes and always version appropriately so you can lock into a specific version if need be.

### Workflow and Pull Requests

_Before_ submitting a pull request, please make sure the following is done…

1.  Fork the repo and create your branch from `main`. A guide on how to fork a repository: https://help.github.com/articles/fork-a-repo/

    Open terminal (e.g. Terminal, iTerm, Git Bash or Git Shell) and type:

    ```sh-session
    $ git clone https://github.com/<your_username>/jest
    $ cd jest
    $ git checkout -b my_branch
    ```

    Note: Replace `<your_username>` with your GitHub username

1.  If you use [mise](https://mise.jdx.dev/), run `mise install` to get Node, Yarn, Python and Mercurial, and skip the next three steps.

1.  Jest uses [Yarn](https://yarnpkg.com/) for running development scripts. If you haven't already done so, please run [`corepack enable`](https://nodejs.org/api/corepack.html#workflows).

1.  Make sure you have `python` installed. Python is required by [node-gyp](https://github.com/nodejs/node-gyp) that is used when running `yarn install`.

    To check your version of Python and ensure it's installed you can type:

    ```sh
    python --version
    ```

1.  Make sure you have a compatible version of `node` installed (the latest LTS is recommended).

    ```sh
    node -v
    ```

1.  Run `yarn install`.

    ```sh
    yarn install
    ```

1.  Run `yarn build` to transpile TypeScript to JavaScript and type check the code

    ```sh
    yarn build
    ```

1.  If you've added code that should be tested, add tests. You can use watch mode that continuously transforms changed files to make your life easier.

    ```sh
    # in the background
    yarn watch
    ```

1.  If you've changed APIs, update the documentation.

1.  Ensure the test suite passes via `yarn jest`. To run the test suite you may need to install [Mercurial](https://www.mercurial-scm.org/) (`hg`). On macOS, this can be done using [homebrew](https://brew.sh/): `brew install hg`.

    ```sh-session
    $ brew install hg # maybe
    $ yarn test
    ```

1.  Run the lint checks. `yarn lint` does not run the ESLint rules that need type information, so CI runs `yarn lint-ts-files` as well.

    ```sh
    yarn lint
    yarn lint-ts-files
    yarn lint:prettier:ci
    ```

#### Changesets

Every pull request that changes a published package needs a changeset, which is a file in `.changeset` that says which packages changed and how. The changelogs and version numbers are generated from these files, so do not edit `CHANGELOG.md` yourself. Changes to tests, documentation and `devDependencies` do not need a changeset.

Run `yarn changeset` and answer the questions, or write the file by hand:

```md
---
jest-util: patch
'@jest/core': none
---

Describe the change in one paragraph, for people who use Jest
```

- Use `patch` for fixes, cleanup, refactoring and dependency updates, `minor` for features and `major` for breaking changes.
- Name every published package you changed. If one of them does not need a release, add it by hand with `none`, since `yarn changeset` does not offer that.
- Write one paragraph, without headings, lists or code blocks.
- The changelog links to the pull request that added the changeset. Set `pr` as shown below to link to another one.

```md
---
jest-util: patch
_:
  pr: 12345
---
```

Run `git add` on the changeset, and then `yarn check-changesets` to check that it is valid and that no package is missing. It compares with `origin/main`. Pass another ref if `origin` is your fork, such as `yarn check-changesets upstream/main`.

#### Testing

Code that is written needs to be tested to ensure that it achieves the desired behaviour. Tests either fall into a unit test or an integration test.

##### Unit tests

Some of the packages within Jest have a `__tests__` directory. This is where unit tests reside in. If the scope of your work only requires a unit test, this is where you will write it in. Tests here usually don't require much of any setup.

##### Integration tests

There will be situations however where the work you have done cannot be tested alone using unit tests. In situations like this, you should write an integration test for your code. The integration tests reside within the `e2e` directory. Within this directory, there is a `__tests__` directory. This is where you will write the integration test itself. The tests within this directory execute jest itself using `runJest.js` and assertions are usually made on one if not all the output of the following `status`, `stdout` and `stderr`. The other sub directories within the `e2e` directory are where you will write the files that jest will run for your integration tests. Feel free to take a look at any of the tests in the `__tests__` directory within `e2e` to have a better sense of how it is currently being done.

It is possible to run the integration test itself manually to inspect that the new behaviour is indeed correct. Here is a small code snippet of how to do just that. This is useful when debugging a failing test.

```bash
$ cd e2e/clear-cache
$ node ../../packages/jest-cli/bin/jest.js # It is possible to use `node --inspect`
PASS  __tests__/clear_cache.test.js
✓ stub (3ms)

Test Suites: 1 passed, 1 total
Tests:       1 passed, 1 total
Snapshots:   0 total
Time:        0.232 s, estimated 1 s
Ran all test suites.
```

#### Benchmarks

Some packages have a benchmark in `__benchmarks__/test.mts`. Most of them use [`bench-node`](https://github.com/RafaelGSS/bench-node), which needs the `--allow-natives-syntax` flag. Build Jest first, then run the file with Node:

```bash
$ yarn build:js
$ node --allow-natives-syntax packages/jest-resolve/__benchmarks__/test.mts
```

The comment at the top of each file shows the exact command and any arguments.

If your change is meant to improve performance, include numbers from before and after it in the pull request. This command compares a base revision with your checkout, uncommitted changes included, and prints a Markdown table for the pull request:

```bash
$ yarn compare-benchmark --base upstream/main --rounds 5 jest-circus 10000 flat
```

Everything after the package goes to its benchmark, and `expect/sandbox` runs `sandbox.mts` in place of `test.mts`. The command installs and builds the base revision in a temporary worktree, and builds your checkout. Each round then runs your version of the benchmark once on each side. The worktree is removed at the end, also after an error or Ctrl+C.

- Do not edit files or run anything else in the meantime.
- If `upstream/main` has commits that your branch lacks, the table includes their effect too. Pass `--base $(git merge-base upstream/main HEAD)` to leave them out.
- A difference is significant if its p-value is below 0.05 divided by the number of rows that have one, because each of them is another chance of a false difference. Use more rounds to find a small difference, or to check a surprising one.

Run `yarn typecheck:benchmarks` after you change a benchmark. It needs the type declarations from `yarn build`.

## Checking Constraints

We use [Yarn Constraints](https://yarnpkg.com/features/constraints) to enforce various rules across the repository. They are declared inside the [`yarn.config.cjs` file](https://github.com/jestjs/jest/blob/main/yarn.config.cjs) and their purposes are documented with comments.

Constraints can be checked with `yarn constraints`, and fixed with `yarn constraints --fix`. Generally speaking:

- Workspaces must not depend on conflicting ranges of dependencies. Use the `-i,--interactive` flag and select "Reuse" when installing dependencies and you shouldn't ever have to deal with this rule.

- A dependency doesn't appear in both `dependencies` and `devDependencies` of the same workspace.

- Workspaces must point our repository through the `repository` field.

- Packages must provide the required peer dependencies of their dependencies. If a published package has the dependency in `dependencies`, the peer must be in `dependencies` or `peerDependencies`.

##### Using jest-jasmine2

There may be cases where you want to run jest using `jest-jasmine2` instead of `jest-circus` (which is the default runner) for integration testing. In situations like this, set the environment variable `JEST_JASMINE` to 1. That will configure jest to use `jest-jasmine2`. So something like this.

```bash
JEST_JASMINE=1 yarn jest
```

#### Additional Workflow for any changes made to website or docs

If you are making changes to the website or documentation, test the website folder and run the server to check if your changes are being displayed accurately.

1.  Locate to the website directory and install any website specific dependencies by typing in `yarn`. Following steps are to be followed for this purpose from the root directory.
    ```sh-session
    $ cd website       # Only needed if you are not already in the website directory
    $ yarn
    $ node fetchSupporters.mjs
    $ yarn start
    ```
1.  You can run a development server to check if the changes you made are being displayed accurately by running `yarn start` in the website directory.

The Jest website also offers documentation for older versions of Jest, which you can edit in `website/versioned_docs`. After making changes to the current documentation in `docs`, please check if any older versions of the documentation have a copy of the file where the change is also relevant and apply the changes to the `versioned_docs` as well.

### Contributor License Agreement (CLA)

In order to accept your pull request, we need you to submit a CLA. You only need to do this once, so if you've done this for another OpenJS open source project, you're good to go. If you are submitting a pull request for the first time, a bot will verify and guide you on how to sign it.

## How to try a development build of Jest in another project

To build Jest:

```sh-session
$ cd /path/to/your/Jest_clone

# Do one of the following:

# Check out a commit from another contributor, and then
$ yarn run watch

# Or, save your changes to Jest, and then
$ yarn test
```

To run tests in another project with the development build of Jest:

```sh-session
$ cd /path/to/another/project

$ node /path/to/your/JestClone/packages/jest/bin/jest [options] # run jest-cli/bin/jest.js in the development build
```

- To decide whether to specify any options, see `test` under `scripts` in the `package.json` file of the other project.

## Bugs

### Where to Find Known Issues

We will be using GitHub Issues for our public bugs. We will keep a close eye on this and try to make it clear when we have an internal fix in progress. Before filing a new issue, try to make sure your problem doesn't already exist.

### Reporting New Issues

The best way to get your bug fixed is to provide a reduced test case. Please provide a public repository with a runnable example.

### Docs translation

We get translations from Crowdin, see https://crowdin.com/project/jest-v2. Any and all help is very much appreciated!

### Security Bugs

See [SECURITY.md](SECURITY.md) for the safe disclosure of security bugs. With that in mind, please do not file public issues; go through the process outlined there.

## How to Get in Touch

[`#testing` on Reactiflux](https://discord.gg/j6FKKQQrW9)

## Code Conventions

- 2 spaces for indentation (no tabs).
- 80 character line length is strongly preferred.
- Prefer `'` over `"`.
- ES6 syntax when possible.
- Use [TypeScript](https://www.typescriptlang.org/).
- Use semicolons;
- Trailing commas,
- Avd abbr wrds.

## Credits

This project exists thanks to all the people who [contribute](CONTRIBUTING.md).

<a href="https://github.com/jestjs/jest/graphs/contributors"><img src="https://opencollective.com/jest/contributors.svg?width=890&button=false" /></a>

### [Backers](https://opencollective.com/jest#backer)

Thank you to all our backers! 🙏

<a href="https://opencollective.com/jest#backers" target="_blank"><img src="https://opencollective.com/jest/backers.svg?width=890"></a>

### [Sponsors](https://opencollective.com/jest#sponsor)

Support this project by becoming a sponsor. Your logo will show up here with a link to your website.

<a href="https://opencollective.com/jest/sponsor/0/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/0/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/1/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/1/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/2/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/2/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/3/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/3/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/4/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/4/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/5/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/5/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/6/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/6/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/7/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/7/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/8/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/8/avatar.svg"></a> <a href="https://opencollective.com/jest/sponsor/9/website" target="_blank"><img src="https://opencollective.com/jest/sponsor/9/avatar.svg"></a>

## License

By contributing to Jest, you agree that your contributions will be licensed under its MIT license.

## Publishing a new release

This project uses [Changesets](https://changesets.dev) to publish to npm from GitHub Actions.

1. When there are changesets on `main`, the release workflow opens a pull request named `chore: release`, or `chore: release (next)` for a prerelease, with the new versions and changelogs, and keeps it up to date. CI skips the pull request, because its changes are generated, and runs on `main` after the merge.
2. Merge the pull request when you want to release. First wait until the release workflow has finished for the latest commit on `main`, so that the pull request contains every changeset.
3. The release workflow builds the packages, then waits for approval. Only reviewers of the `npm-publish` environment can approve. Before you approve, check that CI passed on `main` for that commit, and check the commit and the changes since the previous release in the summary of the run. Reject other runs that wait for the same version.
4. After approval, the workflow publishes the packages to npm, and creates the git tag and the GitHub release. It then posts a link to the release on every pull request in it, and on the issues those pull requests close with a keyword such as `Fixes #123`. Issues linked only through the sidebar get no comment.

Only packages that changed, and those that depend on them, get a new version. `jest` is part of every release.

If publishing fails halfway, use "Re-run failed jobs". Versions that are already on npm are skipped.

GitHub does not let the workflow create a release for a commit whose workflow files differ from those on `main`. If only that step fails, an admin has to create the release by hand, with the tag on the published commit and the notes from [CHANGELOG.md](CHANGELOG.md).

If a changeset was missing from the pull request, nothing is published, and the workflow opens a new pull request with the next version. To publish the version you merged instead, remove that changeset from `main`, wait until the release is published, and add it again with `pr` set to the original pull request. Otherwise, copy the notes of the unpublished version from the changelog to the GitHub release.

### Release notes

To add an introduction or highlights to a release, edit the top section of `CHANGELOG.md` in the release pull request. The `jest` package and the GitHub release get the same text. Use third-level headings (`###`) or lower, because the version is a second-level heading. [Jest 30.5.0](https://github.com/jestjs/jest/releases/tag/v30.5.0) is a good example.

Do this right before you merge, because every push to `main` regenerates the pull request and removes your edits. Do not put `[skip ci]` in the commit message: it can end up in the merge commit, and then the release workflow does not run.

### Prereleases

Run `yarn changeset pre enter next` and commit the result. Every release is then a prerelease such as `31.0.0-next.0`, published with the `next` tag on npm. For the stable release, run `yarn changeset pre exit` and commit that. Wait until no release needs approval before you run either command.

### Adding a package

The release workflow can only publish packages that trust it, and a package must exist on npm before you can set that up. Publish the first version by hand, then run:

```sh
$ npm trust github <package> --file release.yml --repo jestjs/jest --env npm-publish --allow-publish --allow-stage-publish
```

The trust expires if the workflow does not publish the package within two days. You then have to delete it and create it again.
