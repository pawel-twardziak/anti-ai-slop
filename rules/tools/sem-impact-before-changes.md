# Check impact with sem before changing code

When sem is available, run `sem impact` (MCP `sem_impact`) on an entity before you change it, to see what depends on it and which tests reach it. Before changing a function signature or another public interface, list its callers with `sem find --callers` and update or report every caller the change would break.

## Sources

- Untitled list of SEM usage rules supplied by the maintainer; author, URL and license unknown — section "Before modifying code", paraphrased.
- Ataraxy Labs, [sem README](https://github.com/Ataraxy-Labs/sem#readme), MIT OR Apache-2.0 — command names and flags from section "Commands".
