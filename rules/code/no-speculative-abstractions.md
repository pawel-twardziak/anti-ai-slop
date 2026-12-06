# No speculative abstractions

Do not add abstractions, parameters or configuration options that the current task does not need: no helper, base class or interface for code used in one place, and no flexibility nobody asked for.

## Why

Each layer of indirection is code a reader has to follow and a maintainer has to keep. Add it when a second use appears, not before.

## Sources

- forrestchang, [Karpathy-Inspired Claude Code Guidelines](https://github.com/multica-ai/andrej-karpathy-skills) (`CLAUDE.md`), MIT — paraphrased from section 2, "Simplicity First" (no abstractions for single-use code; no unrequested "flexibility" or "configurability").
