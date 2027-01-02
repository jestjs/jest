---
'jest-config': patch
---

Look for a config inside a directory that is a symbolic link, as in any other directory. Jest took the link for a config file and loaded the `main` file of the package in it
