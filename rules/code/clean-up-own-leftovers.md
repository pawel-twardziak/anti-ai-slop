# Clean up only your own leftovers

Remove imports, variables and functions that your own changes left unused. Do not remove code that was already unused before your change unless the user asks.

## Why

Leftovers from the change are the agent's mess; pre-existing dead code may be unused for reasons the agent cannot see, and removing it widens the diff.

## Sources

- forrestchang, [Karpathy-Inspired Claude Code Guidelines](https://github.com/multica-ai/andrej-karpathy-skills) (`CLAUDE.md`), MIT — paraphrased from section 3, "Surgical Changes" ("When your changes create orphans").
