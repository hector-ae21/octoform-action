# Contributing

## Setting up

You need Node 24 or newer.

```bash
npm ci --ignore-scripts
npm run verify
```

`npm run verify` checks formatting, lint and types, and runs the tests. The tests
use no network.

## Rules

- The action has no runtime dependencies and no build step. Code in `src/` runs
  as it is written.
- The action only reads. It must never run a command that writes to GitHub.
- Treat every value from Octoform, the inputs and the event as untrusted.
- Pin every GitHub Action to a full commit SHA with its version in a comment.
- Use Conventional Commits.

## Releasing

1. Set the version in `package.json`.
2. In `CHANGELOG.md`, move the `[Unreleased]` entries to `## [X.Y.Z] - date`.
3. After the merge, push the tag `vX.Y.Z`. The release workflow creates the
   GitHub Release and moves the major tag.
