---
jest-haste-map: patch
_:
  pr: 16241
---

Stop reporting a duplicate manual mock when each mock sits next to the module it mocks, since both are found by path and neither should be deleted. `haste.throwOnModuleCollision` no longer throws for these either
