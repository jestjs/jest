---
'jest-config': major
---

Fail when a `"jest"` key in `package.json` points to a directory that is a symbolic link, as for any other directory. Jest loaded the `main` file of the package in it. The path has to name a config file
