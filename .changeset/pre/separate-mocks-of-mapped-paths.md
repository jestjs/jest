---
jest-resolve: minor
jest-runtime: major
---

Keep mocks of different relative paths apart when `moduleNameMapper` maps them to one file, and warn when a mock of an aliased name also applies to other names, or when an alias with the file name of a mocked path has no mock of its own. A mock of `./image1.png` no longer applies to `./image2.png`, to an alias such as `@/image1.png`, or to code that loads the mapped file directly: mock each name that the code under test loads, or mock the mapped file to cover all of them
