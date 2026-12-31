---
create-jest: patch
---

Replace the config of the project that `create-jest` runs for, not one in the current directory, and give the new file an extension that fits its content. Fail if the project has more than one config file, and replace a config that is a symbolic link instead of the file it points to.
