---
babel-jest: major
'@jest/transform': minor
---

Instrument files for `babel` coverage without `babel-plugin-istanbul`. This removes its dependencies, including `glob@10` and `js-yaml@3`. If the Babel config also uses that plugin, collecting coverage now fails with an error that says so
