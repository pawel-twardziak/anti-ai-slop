# Define success criteria first

Before starting a non-trivial task, decide how you will check that it is done, for example by running a test that reproduces the bug. Keep working until the check passes, or stop and report what blocks it; never weaken the check to make it pass.

## Why

A task with a check can be finished and verified without the user; "make it work" needs the user to judge every attempt.

## Sources

- forrestchang, [Karpathy-Inspired Claude Code Guidelines](https://github.com/multica-ai/andrej-karpathy-skills) (`CLAUDE.md`), MIT — paraphrased from section 4, "Goal-Driven Execution" ("Transform tasks into verifiable goals"); "non-trivial" follows the source's note that trivial tasks need judgment; stopping when the check cannot pass and not weakening the check are added here.
