---
description: Versioning, the pull request titles that drive it, when to cut a release.
---

# Releases and Versioning

Releases are automated by release-please
(`.github/workflows/release-please.yml`). `version.txt` at the root holds the
version, and `package.json` carries no `version` field.
`.release-please-manifest.json` is release-please's own record of the released
version and is never edited by hand.

## What drives the version

A pull request title is a Conventional Commit (`feat:`, `fix:`, `chore:`, ...,
`!` for breaking). Pull requests are squash-merged, so the title is the commit
on `main`, and its prefix decides the bump and the changelog entry:

| Prefix | Use for | Bump (0.x) | Bump (1.0+) | Changelog |
|---|---|---|---|---|
| `feat:` | a new thing the game does | minor | minor | Features |
| `fix:` | the game behaved wrongly and now behaves rightly | patch | patch | Bug Fixes |
| `feat!:` / `fix!:` / `BREAKING CHANGE:` footer | a break: something players or the owner relied on no longer works as it did | minor | **major** | Breaking Changes |
| `perf:` | the game got faster | patch | patch | Performance Improvements |
| `chore:`, `docs:`, `ci:`, `refactor:`, `test:` | no change to what the game does | none | none | hidden |

Breaking changes bump minor until 1.0.0 (`bump-minor-pre-major: true` in
`release-please-config.json`). A break is stated in a `BREAKING CHANGE:`
footer in the pull request body and carried into the squash commit's body. A
pull request mixing kinds takes the highest-impact prefix, or better, is
split.

## When to cut a release

The release pull request merges on the owner's explicit word for it. It needs
the repository setting "Allow GitHub Actions to create and approve pull
requests", since release-please opens it with the workflow's own token.
