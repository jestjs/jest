---
'@jest/transform': major
babel-jest: major
---

Instrument every file Jest selects for coverage: `babel-plugin-istanbul` skipped the files outside the working directory, which lost coverage when Jest ran from a subfolder, the files outside `rootDir` when Jest itself instrumented them, and the files below a `node_modules` folder
