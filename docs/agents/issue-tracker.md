# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues in `stack-junkie/sj-paint`. Use the `gh` CLI.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels` with `--label` filters as needed.
- **Comment**: `gh issue comment <number> --body "..."`.
- **Labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`.
- **Close**: comment with the reason, then `gh issue close <number>`.
- **Sub-issues and blocking**: use GitHub sub-issues and native dependencies where available. Otherwise put `Part of #<n>` or `Blocked by: #<n>` at the top of the body.

In cloud sessions only `gh api` works. Use the REST equivalents, for example `gh api repos/stack-junkie/sj-paint/issues -f title=... -f body=...`.

## Labels

Every issue carries one `Type:` label and one `Status:` label. The issue forms apply `Status: Backlog` and the matching `Type:` automatically. `MoSCoW:` and `Priority:` are set during triage. See `triage-labels.md`.

## Pull requests as a triage surface

**PRs as a request surface: no.**

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.
