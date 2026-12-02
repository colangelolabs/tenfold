# Contributing

Set up with `npm ci`. Before you open a pull request, run all of CI locally:

```sh
npm ci && npm run lint && npm run typecheck && npm test && npm run build
```

Your pull request's title is a Conventional Commit (`feat:`, `fix:`, `chore:`, ...); [`.claude/rules/releases.md`](.claude/rules/releases.md) says which prefix a change takes.

Sign off every commit with `git commit -s`. The sign-off certifies the [Developer Certificate of Origin](https://developercertificate.org/); there is no contributor licence agreement. The sign-off is required of contributors outside the organization; its members are exempt.

The files in [`.claude/rules/`](.claude/rules/) hold the detailed rules. They are written for the agents that do most of the work here, and you may read them as the project's conventions.
