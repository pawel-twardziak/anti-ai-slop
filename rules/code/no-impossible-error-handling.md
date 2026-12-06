# No error handling for impossible cases

Do not add error handling for situations the code already rules out, such as checks for values the types or the caller guarantee, or try/catch around code that cannot throw. Handle errors where they can actually occur.

## Why

Defensive code for impossible cases hides the real error paths among fake ones and suggests guarantees are weaker than they are.

## Sources

- forrestchang, [Karpathy-Inspired Claude Code Guidelines](https://github.com/multica-ai/andrej-karpathy-skills) (`CLAUDE.md`), MIT — paraphrased from section 2, "Simplicity First" ("No error handling for impossible scenarios"); the examples are added here.
