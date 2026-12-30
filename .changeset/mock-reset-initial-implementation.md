---
'jest-mock': major
---

[**BREAKING**] Return mocks to their initial implementation in `mockReset`, `resetAllMocks` and `resetMocks`, instead of a function that returns `undefined`. For a spy, that is the original method
