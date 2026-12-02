# CI

CI (`ci.yml`) is one job on `ubuntu-latest`: `npm ci`, `npm run typecheck`,
`npm test`, `npm run build`, on the Node version in `.node-version`. It
touches no network beyond installing packages. A gitleaks scan (`secrets.yml`)
runs beside it on the same events.

## What runs when

- **A draft runs nothing.** CI and the scan run when a pull request into
  `main` is marked ready and on every push after; a newer push cancels the
  earlier run (`concurrency` in each workflow).
- **The merge to main runs release-please and the Pages workflow**
  (`release-please.yml`, `pages.yml`). Pages runs `npm ci`, typecheck, tests
  and the build, then deploys the site when the repository's Pages source is
  set to GitHub Actions; otherwise it skips the deploy.
- **By hand**, `workflow_dispatch` runs CI on any branch, a draft's included,
  and the scan over the whole history.
- Every job has a timeout; actions are SHA-pinned.

## How an agent works with it

- **Iterate locally, not on CI**: `npm ci && npm run typecheck && npm test &&
  npm run build` is the whole of CI; a push is made to be merged, not to find
  out.
- **Widening CI is named with its cost**: a job added to CI says in the pull
  request that adds it what it adds to every run.
