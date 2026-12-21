# Contributing

## How work flows

1. Every change starts from a GitHub issue. Use the bug, feature or task form.
2. Work on a branch. Never commit to `main` directly.
3. Open a pull request that links its issue with `Closes #<n>` (or `Part of #<n>` when it does not finish the issue). CI rejects a pull request with no linked issue.
4. CI must pass. The owner merges.

Use Conventional Commit subjects and PR titles, for example `fix: keep transparent project backgrounds`.

## Labels

Issue forms apply a `Type:` label and `Status: Backlog`. The owner sets `MoSCoW:` and `Priority:` during triage. `Ready: Agent` and `Ready: Human` say who can pick the issue up. The full mapping is in `docs/agents/triage-labels.md`.

## Paint features and SJ Paint tools

A **Paint feature** exists in Microsoft Paint on Windows 11 and should behave the way it does there. An **SJ Paint tool** is anything Paint does not have. SJ Paint tools are labeled as such and kept apart from Paint features in the interface. Where each one goes is decided per tool in its issue. See `GLOSSARY.md`.

Do not state how Microsoft Paint behaves from memory. Check it on a current Windows 11 Paint and say which version you checked, or cite a Microsoft source.

Do not add Microsoft binaries, icons, model weights or private sample files to the repo.

## Setup

Use the Node.js version in `.nvmrc`.

```sh
npm ci
npm run hooks:install   # optional: runs version and file checks before push
npm run build && npm run desktop   # desktop app
```

## Checks

```sh
npm run version:check
npm run test:files
npm test
npm run build
```

`npm test` runs the editor in headless Chrome and writes `output/verification.json`. Set `PAINT_CHROME_PATH` to use another Chromium, and `PAINT_TEST_NO_GPU=1` to run without a graphics card, as CI does. Run one helper with `npm run test:text -- <name>`, where `<name>` matches `scripts/verify-<name>.mjs`.

`npm test` stops at the first failure. `npm run test:parts` runs the same helpers on a page each, two at a time, and lists every one that fails. A part that fails is run a second time, and the list says when it passed then. The closing checks in `scripts/verify.mjs` itself run only in `npm test`.

Run `npm run test:brushes` when you change a brush or the brush engine. It paints with the built-in brushes and is not part of `npm test`. CI runs it for manual runs and for pull requests that change files the brush parts use (see below). To check that a change leaves every brush stroke as it was, run `node scripts/compare-strokes.mjs <commit>`. It paints with the code of that commit and with the working tree and compares all pixels, which takes several minutes.

To check that a change to the document engine leaves every edit as it was, run `node scripts/compare-edits.mjs <commit>`. It makes the same random edits with the code of that commit and with the working tree, and compares pixels, history, undo, redo and the saved state. Add `--background` to draw whole-picture edits on a worker.

### Which checks a pull request runs

A pull request runs only the drawing and brush parts its files affect. `scripts/select-tests.mjs` reads the changed files and prints the choice, which the CI steps use:

- Only `docs/` or `*.md` files: no drawing parts, no brush parts, no packaged app.
- A version bump (`VERSION`, `src/version.js`, and `package.json` or `package-lock.json` when only their version changed): no parts, and the packaged app.
- `scripts/verify-<name>.mjs` of a part: that part, and no packaged app.
- A file under `src/` listed in `scripts/test-map.json`: the parts the map lists for it, and the packaged app.
- A file under `src/` missing from the map, and anything else (`electron/`, `package.json`, `index.html`, Vite config, styles, shared test helpers, `.github/workflows/`): every part and the packaged app.

When unsure, it runs everything. A push to `main` and a manual run run every drawing part. The cheap checks run on every pull request. To see the choice for your branch, run `node scripts/select-tests.mjs --base origin/main`, or pass `--files <file...>`. Run the chosen parts with `npm run test:parts -- <names>`.

`scripts/test-map.json` lists, for each file under `src/`, the parts in which a function of that file other than its top-level code ran. `npm run test:map` makes it: it runs every drawing and brush part on a fresh page, records the page's JavaScript coverage and writes the file. It takes a long time, so run it with low priority. Files that run only in workers do not show up, so a change to them runs everything. Run `npm run test:map` and commit the result when a part starts to use a file it did not use before, when you add or remove a part, and when you add a file under `src/` that parts use.

Run `npm run test:filters` to check SJ tool search, previews, worker cancellation and all full-size effects against a 1152 × 648 test pattern. It compares the pixels after Undo with the saved image.

Other suites: `npm run test:formats`, `npm run test:local-ai`, `npm run test:display`, `npm run test:verification`. CI also packages the app on Windows and Linux and runs the packaged checks; see `.github/workflows/ci.yml`.

Say which checks you ran in the pull request. Do not report a check you did not run.

Packaged-app checks (`npm run test:windows`, `npm run test:linux`, `scripts/verify-installed-linux.py`) launch the real app. Run them only in CI or a disposable environment, never against a desktop someone is using. `--no-sandbox` and the inspector ports they use are for those test environments only.

`node scripts/verify-windows-update.mjs` installs the built setup and checks Update and restart end to end: cancel at the unsaved question, a successful update and a changed download. It installs software, so it refuses to run unless `GITHUB_ACTIONS` is `true`, `RUNNER_ENVIRONMENT` is `github-hosted` and `SJ_PAINT_TEST_INSTALL=1`. CI runs it after building the Windows installer.

`npm run test:windows -- --workflow installed-ai` runs background removal and object selection against the AI runtime and models already installed through the app. It copies them from `%APPDATA%\Stack Junkie Paint` (or `SJ_PAINT_INSTALLED_PROFILE`) into a disposable profile, reads the installed profile only and downloads nothing. It needs a packaged app from `npm run package:windows`.

## Versions

The version lives in `src/version.js`. A pull request that changes files under `src/` or `electron/` bumps it once and adds a changelog entry:

```sh
npm run version:bump -- <semver>
```

Then describe the change under the new heading in `CHANGELOG.md`. CI checks this with `node scripts/version.mjs pr origin/main`. Documentation, test and tooling changes need no bump.

## Releases

The owner creates releases. CI builds the Windows installer and zip and the Linux `.deb` and tarball as workflow artifacts, each with a `.sha256` file.

Before a release, in a pull request:

- `VERSION` is newer than the last release tag. `npm run version:bump -- <semver>` sets it everywhere.
- The `CHANGELOG.md` heading for that version has the release date, `## [<VERSION>] - YYYY-MM-DD`, and lists every change since the last release.
- `docs/releases/v<VERSION>.md` holds the release notes.

`npm run version:release` checks all three, and the Release workflow refuses to publish without them.

To publish, wait for CI on `main` to pass, then run the **Release** workflow from the Actions tab on `main`. It tags `v<VERSION>` and attaches the packages CI built for that commit. It uses `docs/releases/v<VERSION>.md` as the notes if the file exists.

## Code rules

- The document engine (`src/engine.js`) owns editing, limits, undo/redo and saved state. Do not duplicate its checks elsewhere.
- Keep Electron `contextIsolation` and `sandbox` on and `nodeIntegration` off. IPC handlers validate the sender and their inputs. The renderer never gets Node.js or arbitrary paths.
- Native saves go through the atomic-write helper.
- A failed or canceled operation leaves the current drawing unchanged.
- Do not commit `node_modules/`, `dist/`, `release/`, `output/`, credentials or private drawings.

## Security

Report vulnerabilities privately. See [SECURITY.md](SECURITY.md).
