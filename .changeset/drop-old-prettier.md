---
jest-snapshot: major
---

Drop support for Prettier 1 and 2. Writing inline snapshots needs Prettier 3 or later, or `prettierPath: null`. Also indent inline snapshots by 2 spaces if the Prettier config has no `tabWidth`, instead of 1, and format each project with its own Prettier
