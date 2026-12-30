---
'@jest/expect-utils': patch
---

Ignore extra properties of received objects with circular references in `toMatchObject`, which wrongly rejected them, and compare objects that link to each other much faster. A `.not.toMatchObject` assertion that relied on the wrong result can now fail
