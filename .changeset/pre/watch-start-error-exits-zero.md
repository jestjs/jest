---
'@jest/core': patch
---

Report an error that stops watch mode from starting when the config has deprecation warnings, such as two watch plugins with the same key. Before, Jest exited with code 0 and no message, both after the user pressed Enter at the prompt and without a terminal, where there is no prompt. The prompt also restores stdin when it ends, so Ctrl-C still works in a program that calls `runCLI` and gets such an error
