# Review commit ranges with sem certify

When sem is available and you review a commit range or pull request, run `sem certify <base>..<head>` (MCP `sem_certify`) and report the changed entities, the signature changes whose callers the range leaves unchanged, and the tests the change reaches. Name each possible breaking change with the entity and the callers it affects.

## Sources

- Untitled list of SEM usage rules supplied by the maintainer; author, URL and license unknown — section "Code review", paraphrased.
- Ataraxy Labs, [sem README](https://github.com/Ataraxy-Labs/sem#readme), MIT OR Apache-2.0 — what a certificate contains, from section "sem certify".
