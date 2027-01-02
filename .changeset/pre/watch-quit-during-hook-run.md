---
'@jest/core': patch
---

Stop a run in watch mode when the user presses `q`, or another key that stops runs, if an `onTestRunComplete` hook of a watch plugin started that run. Before, the run continued until its end
