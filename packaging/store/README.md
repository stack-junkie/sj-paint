# Desktop store packages

Both builds wrap the x64 Electron application produced by this checkout. They check the packaged name and version against `package.json` and `VERSION`. Outputs and SHA-256 files go to `release/store/`. Run `node --test packaging/store/store.test.mjs` after `npm ci` to check identities, version rules, artwork, launcher arguments and metadata.

## Windows

On Windows x64 with the Windows 10 or 11 SDK, run

```powershell
npm run package:windows
node packaging/store/msix.mjs
```

The build finds the newest x64 MakeAppx in Windows Kits. Set `MAKEAPPX_EXE` to use another SDK installation. The script generates tile logos from `assets/sj-paint.png`, packs the desktop payload, unpacks the MSIX to a temporary directory and compares each file with its source. [MakeAppx validation](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool) checks the package structure. Installation, upgrade and Store certification require separate tests.

The default build has a dedicated preview identity. For a 0.x.y development build, the preview MSIX version is 1.x.y.0. The application still reports 0.x.y. The preview and Store identities have separate installation histories.

### Prepare an upload

1. Reserve the product name in Partner Center. Copy the following exact values from the reservation and Product identity page into the build environment.

   | Variable | Value |
   | --- | --- |
   | `SJ_MSIX_NAME` | Package identity name |
   | `SJ_MSIX_PUBLISHER` | Publisher distinguished name including `CN=` |
   | `SJ_MSIX_PUBLISHER_DISPLAY_NAME` | Publisher display name |
   | `SJ_MSIX_DISPLAY_NAME` | Reserved product display name |

2. Rebuild the Windows package from a release commit with a nonzero major version. Run `node packaging/store/msix.mjs --store`. The [Store version rules](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/package-version-numbering) reserve the fourth component for Microsoft. The build sets it to zero.
3. The output is an unsigned x64 MSIX. Use a separate, appropriately signed test copy for sideloading. Test launch, saving and reopening a layered drawing, the app update experience, upgrade from a previous package, uninstall and reinstallation. Run the Windows App Certification Kit and follow the [Microsoft Store readiness checklist](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist). The desktop Electron entry point requires `runFullTrust`. Explain the desktop file operations and native helpers during review.

## Linux

The local bundle uses the [Flatpak command line](https://docs.flatpak.org/en/latest/flatpak-command-reference.html) and [Electron BaseApp](https://docs.flatpak.org/en/latest/electron.html). The build needs Linux x86_64, Flatpak, OSTree, `desktop-file-validate`, AppStream 1.x and the following installed refs for the build account.

- `org.freedesktop.Platform//25.08`
- `org.freedesktop.Sdk//25.08`
- `org.electronjs.Electron2.BaseApp//25.08`

```sh
npm run package:linux
node packaging/store/flatpak.mjs
```

The build stages the unpacked application, a Zypak launcher, licenses, icon, desktop entry and AppStream metadata. It checks the launcher, desktop entry and metadata, exports a local repository, builds the bundle and imports it into an independent temporary repository for a metadata and integrity check.

The sandbox uses Wayland with X11 fallback, shared IPC for X11, DRI for graphics, PulseAudio for the sound recorder and network access for optional model downloads. File choices go through the desktop portal. Test open, Save As, overwrite, layered projects, recovery and exports on a Linux desktop with a working file chooser portal. Verify real model setup before advertising local AI in the sandbox.

In a disposable test account with the runtime available, install and launch the local build with

```sh
flatpak install --user --bundle "release/store/sj-paint-$(cat VERSION)-linux-x86_64.flatpak"
flatpak run io.github.stack_junkie.sj_paint
```

### Flathub

The local bundle is for testing. [Flathub's inclusion policy](https://docs.flathub.org/docs/for-app-authors/requirements#generative-ai-policy) requires a human to independently author the submission manifest and handle submission and review. It prohibits AI assistance on that manifest and requires disclosure of generated material in the application, documentation and packaging, including the parts affected and approximate extent. Check the [current submission process](https://docs.flathub.org/docs/for-app-authors/submission) and confirm control of the GitHub project before release. The local build generates no Flathub submission manifest and performs no publication.
