---
'@jest/core': patch
---

Stop a run that finds no tests or no repository at that point. It no longer calls reporters or writes `--outputFile`, wherever its output goes. Before, it could still do both if its output went to a file or to a pipe that had not drained
