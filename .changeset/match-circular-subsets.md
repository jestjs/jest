---
'@jest/expect-utils': patch
---

Match a circular reference in `toMatchObject` when it leads back to the two objects that are already being compared. This accepts some circular objects that were wrongly rejected, such as ones with extra properties, and compares objects that link to each other much faster. A `.not.toMatchObject` assertion that relied on the wrong result can now fail
