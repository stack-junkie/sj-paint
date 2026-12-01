# Domain docs

Single-context repo.

## Before exploring, read these

- `GLOSSARY.md` at the repo root.
- `docs/adr/` for decisions that touch the area you are about to change.
- `docs/paint-parity.md` for what matches Microsoft Paint, what diverges and what is an SJ Paint extra.

If a file does not exist yet, proceed silently. The glossary and ADRs are created lazily when a term or decision is actually resolved.

## Use the glossary's vocabulary

When output names a domain concept (issue title, test name, refactor proposal), use the term as `GLOSSARY.md` defines it. If the concept is missing, note the gap instead of inventing a synonym.

## Flag ADR conflicts

If a change contradicts an existing ADR, say so explicitly instead of silently overriding it.
