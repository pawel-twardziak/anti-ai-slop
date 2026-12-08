# Check your changes with sem

When sem is available and you have changed code, run `sem diff` (MCP `sem_diff`) to confirm which entities you changed, `sem impact --diff HEAD --tests` to find the tests the change reaches, and `sem check` (MCP `sem_check`) to run the project's own checks; then run any affected tests that `sem check` did not. Treat `sem check` exit code 2 ("could not decide") as unverified rather than passed, and do not report a change as correct on static analysis alone.

## Sources

- Untitled list of SEM usage rules supplied by the maintainer; author, URL and license unknown — section "After modifying code" and "Do not assume static analysis proves correctness" from section "Fallback", paraphrased.
- Ataraxy Labs, [sem README](https://github.com/Ataraxy-Labs/sem#readme), MIT OR Apache-2.0 — `sem check` exit codes and `sem impact --diff` from sections "sem check" and "sem impact".
