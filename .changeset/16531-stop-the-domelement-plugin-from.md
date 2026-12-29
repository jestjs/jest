---
pretty-format: patch
_:
  pr: 16531
---

Stop the `DOMElement` plugin from throwing and catching a `TypeError` for every `null` or `undefined` value it tests, which made printing objects with many `null` fields slow
