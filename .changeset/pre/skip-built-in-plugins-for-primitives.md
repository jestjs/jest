---
pretty-format: patch
---

Skip the built-in plugins when printing primitives, property names, and plain objects and arrays, which they never match. Printing a large GeoJSON object with all built-in plugins takes 4.4 ms instead of 13.7 ms, and printing 3,000 small objects without a prototype takes 1.7 ms instead of 4.5 ms
