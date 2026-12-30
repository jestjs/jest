---
'@jest/reporters': major
---

Merge coverage for Yarn Plug'n'Play virtual paths into the corresponding real files so that peer-dependent workspaces appear once in Babel and V8 coverage reports. Coverage percentages can change, so a `coverageThreshold` that passed before can fail.
