# Working on Stack Junkie Paint

## Goal

SJ Paint should work and feel like Microsoft Paint on Windows 11. SJ Paint tools (anything Paint does not have) are added on top, labeled as SJ Paint tools and kept apart from Paint features in the interface. Where each SJ Paint tool goes is decided case by case with the owner. Terms are defined in `GLOSSARY.md`.

Windows is the primary platform. Keep Linux desktop support.

SJ Paint is a desktop app only. Do not build, serve, publish or document a web or browser version. The test runners load the editor in a headless browser engine; that is the only browser use allowed.

## Rules

- Do not make assumptions. If you have not verified something, do not write it as fact in code comments, docs, issues or reports. This includes how Microsoft Paint behaves: check a current Windows 11 Paint, cite a Microsoft source, or ask the owner.
- Write plainly and briefly. Never use em dashes. Do not pad documents with caveats, history or evidence logs.
- Do not keep a parity status document. Gaps against Paint are tracked as GitHub issues.
- Do not bundle Microsoft binaries, icons, model weights or private sample files. Keep `ATTRIBUTION.md` current when dependencies or models change.
- Do not open visible apps or use the owner's desktop, browser or clipboard. Use headless tests and disposable environments.
- Do not create releases, install system software or change user settings without being asked.

## Workflow

- Every change has a GitHub issue. Work on a branch and open a pull request that links the issue with `Closes #<n>` or `Part of #<n>`. Do not commit to `main`.
- Use Conventional Commit subjects and PR titles.
- A pull request that changes `src/` or `electron/` bumps the version once with `npm run version:bump -- <semver>` and adds a changelog entry.
- Before a release is tagged, confirm the version is bumped past the last release tag, the changelog heading for it carries the release date and lists every change, and the release notes exist. `npm run version:release` checks this.
- Run the checks that fit the change: `npm run version:check`, `npm run test:files`, `npm test`, `npm run build`. Report only checks you ran, with their results.
- Details are in `CONTRIBUTING.md`.

## Implementation

- The document engine owns editing semantics, document limits, undo/redo and saved-state identity. Reuse its limits instead of adding checks in consumers.
- Preserve transparent pixels, layer order, visibility, opacity, selections and document state across file and editing operations. Decode and validate a replacement document before changing the current one.
- Save new layered documents as `.sjpaint` and keep opening legacy `.linuxpaint` projects.
- Keep Electron `contextIsolation` and `sandbox` enabled and `nodeIntegration` disabled. Native IPC validates the sender and request bounds. Do not expose arbitrary paths or Node.js to the renderer.
- Use the atomic-write helper for native saves. Clean up only resources the operation owns.
- Fix the source of a problem. Avoid wrappers and test-only behavior that hide a failure.
- Do not commit generated builds, dependencies, test output, release archives, local configuration or credentials.

## Agent skills

Skills are vendored in `.claude/skills/`.

### Issue tracker

GitHub issues in `stack-junkie/sj-paint`. See `docs/agents/issue-tracker.md`.

### Triage labels

This repo's `Type:`, `Status:`, `MoSCoW:`, `Priority:` and `Ready:` labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
