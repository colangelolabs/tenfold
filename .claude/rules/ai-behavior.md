---
description: GitHub access, reviews, merging, branch names, starting from the current base.
---

# Agent Behavior

For an agent changing Tenfold.

## GitHub access

An agent reaches GitHub through `gh`, signed in as the owner with a
fine-grained token limited to the repositories the work needs, with an
expiry and `colangelolabs` as its resource owner. An agent whose `gh auth
status` names another account, or none, says so once and asks.

## Reviews

The `independent-review` skill is the only pull request review. Every pull
request gets it once its draft is done, before it is marked ready, and on each
batch of fixes; the review is posted to the pull request and every finding is
fixed or answered with the reason. A pull request of an Amdahlia task (a
branch under `amdahlia/`) is the exception: its crew's reviewer reviews it.

## A pull request merges once reviewed and green

Every change reaches `main` through a pull request opened as a draft, never a
commit to `main`. **The agent merges it (squash) once the skill has reviewed
it, each finding is fixed or answered, and CI is green on the pull request's
current head.** The squash commit's title is the pull request title and its
body is set explicitly: empty, or the `BREAKING CHANGE:` footer
(`releases.md`).

That never covers the release pull request, which merges on the owner's word
for it, or a session on an `amdahlia/` branch, which merges only on the
owner's explicit word for that pull request.

## Start from the current base

Before the first edit on a branch: `git fetch origin`, then `git
merge-base --is-ancestor origin/<base> HEAD`, the base being the pull
request's target. Behind with no commits of its own: `git merge --ff-only
origin/<base>` (narrowing dotai's no-pull rule for its own branch); with
commits of its own, merge the base in. A failed fetch or a conflicting merge
stops the work with a word. Once the pull request is open, merge the base only
for a conflict or where GitHub requires an up-to-date branch: each merge
reruns CI.

## Branch names

dotai's `agent-conduct.md` names a branch. One branch per pull request; a
follow-up after a merge takes a new name from `origin/main`.
