---
'@jest/reporters': patch
---

Print the errors of the failed test files in `GitHubActionsReporter` when a test file has only skipped tests, and when `--bail` stops the run. The reporter also no longer throws when a custom runner reports more results than there are test files
