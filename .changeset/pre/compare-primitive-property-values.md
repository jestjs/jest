---
expect: major
---

Compare the expected value in `toHaveProperty` when the last property belongs to a primitive. For example, `expect({name: 'Ada'}).toHaveProperty('name.length', 6)` now fails because the length is 3
