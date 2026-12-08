# Check that sem is installed

When a task involves finding, changing or reviewing code in a Git repository, check once per session whether [sem](https://github.com/Ataraxy-Labs/sem) is available, as the sem MCP tools (`sem_find`, `sem_impact` and others) or as the `sem` CLI; if `sem --version` names GNU parallel, that is a different program. If sem is missing, tell the user once, give an install command for their system, such as `brew install sem-cli`, `winget install AtaraxyLabs.sem` or `cargo install --locked sem-cli`, and continue with standard search, Git and project tools. Do not install sem without the user's approval.

## Sources

- Original to this repository: the check and the install proposal.
- Ataraxy Labs, [sem README](https://github.com/Ataraxy-Labs/sem#readme), MIT OR Apache-2.0 — install commands from section "Install" and the GNU Parallel clash from section "Name conflict with GNU Parallel", paraphrased.
- Untitled list of SEM usage rules supplied by the maintainer; author, URL and license unknown — "If SEM is unavailable … use standard file search, Git and project tools" paraphrased from section "Fallback".
