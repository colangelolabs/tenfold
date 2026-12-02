---
name: independent-review
description: Review a pull request's diff by tracing every changed function, rule and name through what reads it, verifying each finding, and posting the review to the PR. This repository's only PR review. Use it unasked when a PR's draft is done, before it is marked ready; on each batch of fixes for its findings, before they are pushed; and when the user asks for a review.
---

# Independent Review

Its depth comes from tracing, not from reading the hunks: every function,
rule or name the diff changes is followed into every file that relies on it.

## When

When to run it is `ai-behavior.md`'s *Reviews*. Fixes for a review's
findings get steps 2 to 6 on the local `<reviewed head>..HEAD` before they
are pushed, not posted; step 8 reports them once pushed.

## 1. Fix the range

- The PR's base and head SHAs and title: `gh pr view <n> --json
  baseRefOid,headRefOid,title`.
- A first review covers base against head; a later one, the last reviewed
  head against the PR's head, with the earlier findings' threads read so
  none is raised twice (`gh api repos/colangelolabs/tenfold/pulls/<n>/comments`).
- `git fetch origin`, then `git diff <from>...<to>` and `git log --oneline
  <from>..<to>`. Review the pushed head, never the working tree.

## 2. Gather what the reviewers are held to

By path, read before the diff:

- The owner's `reviewing.md` (`$CLAUDE_CONFIG_DIR/rules/reviewing.md`, or `~/.claude/rules/reviewing.md` when that is unset; from dotai),
  by path, since reviewer agents may not get user rules. It decides what to
  flag; this skill's severity scale and posting format (steps 6 and 7) win
  where the two differ.
- `CLAUDE.md` and every file in `.claude/rules/`.
- The PR's title and body, as the claim the diff must meet.

## 3. Run the checks

On the head, in a scratch worktree (`git worktree add <scratchpad>/review
<head>`): `npm ci && npm run lint && npm run typecheck && npm test && npm run
build`. Anything the diff adds that fails is a finding. Any test the diff adds
or edits is run alone, and shown to fail without the change it covers where
that is cheap. Remove the worktree when done.

## 4. Review from fresh context

**One** `general-purpose` agent, read-only (`git diff`, `git show`, `git
log`, grep, Read), told: *the focus is where to start, not where to stop;
report anything wrong in the diff.* Its focus:

- **Correctness.** Each changed function against its callers and against
  edge inputs: empty, missing, off by one, the boundary.
- **Contracts.** Every name the diff adds or renames (a function, a file, a
  script, a setting) grepped through every file that reads it.
- **The repository's rules.** Rule by rule, each file in `.claude/rules/`
  held against the diff.
- **Tests and documentation.** New behaviour has tests that check outcomes,
  and a README, rule or comment sentence the diff made false is updated in
  the same diff.

Each finding: file, line on the head, severity, a one-sentence claim, the
concrete failure, and the fix where it is small.

## 5. Verify every finding

Before posting, try to break each one: open the lines, look for the rule
that already covers it. Each ends **confirmed**, **plausible** (real if a
named assumption holds) or **refuted**. Post confirmed and plausible; drop
refuted ones.

## 6. Rank

- 🔴 **Critical** -- a secret committed; a way to reach `main` without review.
- 🟠 **Major** -- wrong behaviour; a broken reference; a weakened rule.
- 🟡 **Minor** -- an unlikely edge, a stale document.
- 🔵 **Trivial** -- worth one line; posted in a folded section.

## 7. Post

A PR review with each finding inline on its line and the walkthrough as the
body (`gh api --method POST repos/colangelolabs/tenfold/pulls/<n>/reviews
--input review.json`, its `body`, `"event": "COMMENT"` and `comments`, since
GitHub refuses an approval or a change request on the author's own PR). If the
review is refused, post it as one conversation comment.

```markdown
## Independent review -- `<from7>..<to7>`

### Walkthrough
<two or three sentences: what the diff does>

**Merge risk:** <low | medium | high> -- <the one reason>

### Findings (<n>)

#### 🟠 Major · <category> -- [`path:line`](<link>)
**<the claim, one sentence>**

<the failure and the evidence>

### Checked and clean
<one line per area traced that held up>
```

With no finding, the review still posts: what was traced, "no findings".

## 8. After the review

Fix the confirmed findings on the branch, or answer each with the reason.
The fixes get their own pass before the push. Once pushed, one follow-up
comment lists each finding with the sha that fixed it or the answer given.
