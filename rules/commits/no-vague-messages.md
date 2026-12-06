# No vague commit messages

When writing a commit message, name the change and its reason in specific terms. Do not use subjects such as "Update files", "Fix bug" or "Improvements", and do not list every file you touched.

## Why

The log is read when something breaks. A subject that says what changed, and a body that says why, lets someone find the right commit without opening every diff.

## Examples

### Bad

```
Update files
```

### Good

```
Retry payment capture once on HTTP 429

The provider rate-limits bursts during checkout peaks; a single retry
after the Retry-After delay recovers most of these failures.
```

## Sources

- Chris Beams, [How to Write a Git Commit Message](https://cbea.ms/git-commit/) — paraphrased: the subject says what, the body says why.
