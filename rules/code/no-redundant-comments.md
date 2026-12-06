# No comments that restate the code

Do not write comments that say what the next line of code does. Comment only what the code cannot say itself: why it is written this way, constraints, non-obvious ordering, workarounds and links to the issue that explains them.

## Why

A comment that repeats the code doubles what a reader must scan and goes stale the first time the code changes. Comments that explain intent and constraints are the ones that save a reviewer time.

## Examples

### Bad

```js
// Increment the retry counter
retries += 1;
```

### Good

```js
// The payment API rate-limits bursts; back off before the third attempt.
retries += 1;
```

## Sources

- Original to this repository.
