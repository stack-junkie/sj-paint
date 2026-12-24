# Stack Junkie Paint

Stack Junkie Paint (SJ Paint) is a desktop drawing app for Windows and Linux. The goal is to work and feel like Microsoft Paint on Windows 11, then add SJ Paint tools on top. It is not finished: open [issues](https://github.com/stack-junkie/sj-paint/issues) track what does not match Paint yet.

## Showcase

![A figure in black screams in front of a slanted fence under a streaked orange and grey sky](docs/showcase/the-scream.webp)

*The Scream, redrawn in SJ Paint.*

| [![A red moon glows above mist and ripples in dark blue water](docs/showcase/night-toil.png)](docs/showcase/night-toil.png) | [![Lights along a rocky shore reflect in blue water beneath a trail of stars](docs/showcase/imitation-of-an-art-piece.png)](docs/showcase/imitation-of-an-art-piece.png) |
| :---: | :---: |
| *Night Toil* | *Imitation of an Art Piece* |

## Install

Installers are on the [latest release](https://github.com/stack-junkie/sj-paint/releases/latest) page. All builds are x64 and unsigned. See **File > About SJ Paint** for your version. For updates, choose **File > Check for updates**. On the Windows setup version, **Update and restart** downloads and verifies the setup program, asks about unsaved drawings, installs the update and opens the new version. On the portable ZIP and on Linux, **Download update** saves the verified package in Downloads. Save your work and close SJ Paint before installing or extracting it.

Releases can be behind `main`. To get everything listed below, [run from source](#run-from-source).

Each download has a `.sha256` file next to it if you want to check the download.

### Windows

1. Download `sj-paint-<version>-windows-x64-setup.exe`.
2. Run it. It installs for the current user, adds desktop and Start menu shortcuts and starts the app. The build is unsigned, so Windows may show a warning first.

To use it without installing, download `sj-paint-<version>-windows-x64.zip`, extract it and run `Stack Junkie Paint.exe` in the `sj-paint` folder.

To check a download in PowerShell, compare the output with the `.sha256` file:

```powershell
Get-FileHash .\sj-paint-<version>-windows-x64-setup.exe -Algorithm SHA256
```

### Linux

**Ubuntu, Mint, Debian**: download `sj-paint-<version>-linux-amd64.deb` and install it:

```sh
sudo apt install ./sj-paint-<version>-linux-amd64.deb
```

**Other distributions**: download `sj-paint-<version>-linux-x64.tar.gz` and extract it:

```sh
tar -xzf sj-paint-<version>-linux-x64.tar.gz
./sj-paint/run-paint.sh          # run without installing
./sj-paint/install-linux.sh      # or install for your user
```

`install-linux.sh` copies the app to `~/.local/opt/sj-paint` and adds a launcher under Graphics in your app menu. It does not need root.

To check a download, run this in the folder that holds both files:

```sh
sha256sum -c sj-paint-<version>-linux-amd64.deb.sha256
```

## Run from source

This works the same on Windows and Linux. You need Git and the Node.js version in `.nvmrc` (24.14.0).

```sh
git clone https://github.com/stack-junkie/sj-paint.git
cd sj-paint
npm ci
npm run build
npm run desktop
```

After pulling new changes, run `npm ci` and `npm run build` again before `npm run desktop`.

To build your own packages, run these on the platform you are building for. The output goes to `release/`.

| | Windows | Linux |
| --- | --- | --- |
| Unpacked app | `npm run package:windows` | `npm run package:linux` |
| Installer | `npm run installer:windows` (setup `.exe`) | `npm run installer:linux` (`.deb`) |
| Archive | `npm run archive:windows` (`.zip`) | `npm run archive:linux` (`.tar.gz`) |

Run the unpacked app step first; the installer and archive steps use its output.

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and how work is tracked.

## Set up local AI

Remove background, Object select, Magic select and Generative erase run on your computer. They need a one-time download.

1. Open **AI > Set up local AI**.
2. The dialog shows the download size, the free space needed and the model licenses. If a feature supports it, you can choose CPU or NVIDIA GPU (CUDA). NVIDIA needs a compatible installed driver.
3. Start the install and wait for it to finish. It downloads and verifies the models and a private Python runtime into the app's data folder.

After setup, images stay on your computer. No account is needed. Model sources and licenses are in [ATTRIBUTION.md](ATTRIBUTION.md).

## Recover a drawing

SJ Paint keeps a local recovery copy while you work. After an interruption, choose **Recover** to open it as an unsaved layered project, or **Later** to keep it in **Settings > Recover drawings**. Saving the recovered project asks for a new destination. **Delete copy** asks for confirmation.

The first copy is scheduled five seconds after an edit. Each later copy waits at least 15 seconds, or 20 times as long as the last copy took if that is longer, up to 5 minutes. Layers that have not changed since the last copy are not encoded again. A stroke in progress or an open file operation can delay a copy. A crash can lose changes since the last copy. The 500 MiB project file limit also applies to recovery. Turn off automatic copies under **Settings > Drawing recovery**.

## Features

![Night Toil open in the dark theme with the SJ bar and Layers panel visible](docs/sj-paint.png)

### Paint features

These follow Microsoft Paint on Windows 11.

- Pencil, fill, text, eraser, color picker and magnifier.
- Nine brushes and 23 shapes with outline and fill styles.
- Rectangle and free-form selection with move, resize, rotate, crop, invert and transparent selection.
- Rotate, flip, resize, skew and canvas resizing.
- Layers with show/hide, duplicate, merge, reorder and a background color.
- Opens and saves PNG, JPEG, BMP, GIF (one frame), WebP and TIFF.
- Opens and saves Microsoft Paint `.paint` projects in the one variant that has been tested. Other variants are rejected with an error.

### SJ Paint tools

These are things Microsoft Paint does not have. In the app they carry an SJ mark. Open **SJ Paint tools** to search by name or task. Choose a group to narrow the list. Press Enter to open the highlighted result or Escape to return to the drawing. The SJ bar holds shortcuts to the ones you use most. Choose **Customize shortcuts** to pin tools to the SJ bar or the quick bar beside Save. You can also move the SJ bar to the left edge and change the icon size.

**Drawing**

- 953 SJ brushes in eight families, each split into types such as Graphite, Watercolor or Halftone. Search by name, type or subject, star favorites or open Recent. Brushes you make are under Custom. Browse types shows every brush type as a tile. The Preview size slider makes the brush previews smaller or larger. Textures fill in as you go over them again. A texture set to Fixed on picture stays lined up. Edit a brush to combine two tips, change texture scale and angle, or let the texture stay fixed on the picture, move with the tip or follow the stroke. Choose **SJ Paint tools > Make brush from selection** to turn a selection into a recolorable stamp.
- Natural media brushes: thick paint with lit ridges, bristles that pick up color and run dry, watercolor that pools at its edges, flowing particles, warping, and dodge and burn. Watercolor can also have a flat tip or fall in separate drops, thick paint can stand up in bumps, and feathered paint mixes with what it runs over under a soft tip.
- Brushes with an end: the line thins out where the stroke stops, or carries one arrowhead or leaf there. The end follows the pointer while you draw.
- Pixel brushes that paint whole squares on a grid: a line whose width follows pen pressure, and a filled outline.
- Path memory brushes join the newest part of a stroke to earlier parts near it, as webs, fur, shading or curves that fan out in the bends. Shape builder brushes fill the outline you draw, cut it out of the picture or lay boxes along it. Grid brushes put rings and fans on a fixed grid.
- Brushes that rework what is already painted: sharpen, color and overlay tints, poster colors, mosaic, water with a dark fringe, whole-pixel warp for pixel art, smudging that scatters or lays down color as it goes, drops of water that push the paint aside, and a brush that lifts paint toward Color 2.
- Clone brushes copy one part of the active layer to another. Choose a clone brush, click the spot to copy from, then paint where the copy should go. A dashed ring shows where the brush is copying from. **Set source** in the SJ bar picks another spot. You can give it a key in **Custom shortcuts…**.
- Normal map brushes paint the direction of the stroke as a surface direction, for lighting in games and 3D, with the green channel either way up.
- A chili pepper stamp that keeps its own colors, whatever Color 1 is.
- Sprig brushes that grow ivy, blossom, coral or a chain along the stroke.
- Transparent as Color 1 or Color 2: the SJ brush in use erases with its own tip and texture. Brushes that only change what is already painted, such as blending, warping, toning and clone brushes, cannot erase.
- Stroke stabilizer and symmetry.
- Shape outlines drawn with an SJ brush, from the SJ section of the Outline menu.
- Gradients.
- Snap shapes: turn it on in the SJ menu, or in the SJ bar with an SJ brush, and hold still at the end of a pencil or brush stroke to get a clean shape: a line, an arc, a line with corners, an ellipse, a triangle, a rectangle or another polygon of up to six sides. Keep holding and move to resize and turn it. Escape takes the stroke back.

![The SJ brush library with search, favorites, recent brushes and stroke previews](docs/sj-brushes.png)

**Custom shortcuts**

Open **SJ Paint tools > Custom shortcuts…** to choose the key or mouse Back or Forward button that switches to a tool or brush. Turn on **While held** to use the tool only until you let go. Add as many as you like, change the built-in tool keys, or choose **Reset to defaults**.

**Quick menu**

The quick menu is a circle at the pointer with your first eight favorite brushes, recent colors, zoom, **Mirror view**, **Hide panels** and **Swap with the previous color**. With no favorite it shows recent brushes. Set a key or mouse button for **Quick menu** in **Custom shortcuts…**, or open it from **SJ Paint tools**. Right-click a color or hold Shift to set Color 2. It closes on a choice, Escape or a click outside. The arrow keys, Tab and Enter work in it too.

**Drawing defaults and recent colors**

Open **Settings > Drawing defaults** to choose the starting tool, SJ brush, brush and eraser sizes and opacity, colors, tolerance, stabilizer and Pixel pen behavior. Choose **Use current tools and colors** to start from the current drawing setup. Changes apply at the next launch.

SJ Palette remembers up to eight recent colors. Clear the list or turn off color history in Settings. Saved palettes and custom color slots stay separate.

**Colors**

- Hold the button down with the Color picker to see the new color beside the current one, then let go to take it. Escape keeps the current color. **Swap with the previous color** goes back to the color from before the last pick, and custom shortcuts can run it.
- **SJ Palette** keeps named palettes separate from the ten ribbon slots. Use **Add colors** to paste hex or RGB lists, import a file or sample a picture. Set darker and lighter counts to zero for plain swatches. Import a palette ZIP, JSON, RGB or grayscale ASE, GPL, CSS or text file. Export saves an SJ palette as JSON.
- Choose **Add colors > Color picker** to build a palette from the picture. Each click adds the color under the pointer. Press Esc, click **Done** or choose a tool to stop.
- **Add colors > Matching colors** shows the complementary, analogous and triadic colors of Color 1. Click one to use it, or choose **Add** to put a set in the palette.
- To keep groups of swatches apart, choose **••• > Add empty slot**. It goes after the selected swatch and can be moved and deleted like one. **By color** sorts each group on its own.
- Choose **New**, **Append** or **Replace** when adding, importing or extracting colors. Replace asks for confirmation. Drag a swatch onto another to move it, or click its hex value and choose **Delete color**. **Undo palette edit** takes back one change at a time.
- Choose **Finish palette** to paint with a compact swatch window. Drag the title bar to float it or dock at any of the four edges. Use the position menu for the same choices. **Edit** reopens the builder.
- In SJ Palette, click for the primary color or right-click for the secondary. Click the hex value to edit or delete a swatch. **Make shades** works in both views. Preview the new shades, then choose **Add to palette**. The dot in the preview marks the original. To fill the gaps in a family, choose **Between colors in this family**.
- Open **•••** in the builder for search, palette management and **Brush colors**. Choose **Select multiple** to check colors for a batch edit or click **Use for brush** to paint with them. Choose **Current color** to return to the usual brush behavior. Two-color details such as neon tubes use the secondary color.
- **Order** sets how colors are arranged before they are saved from a picture, a list or an imported palette. **By color** puts grays first, then each color from dark to light. For your own order, drag swatches and row handles, or choose **Custom** and move the focused one with the arrow keys. To reorder a saved palette, choose **Arrange colors…** under **•••**.
- Palette from picture extracts representative or exact colors from an image or selection. **Detect swatches** finds color blocks and keeps their rows. Review the results before saving.

**Workspace**

The **SJ panes** buttons beside Layers show or hide History, Filters, Brushes, Palette, Reference, Navigator, Brush settings, Tool options, Transform and Favorites. Hover over an icon for its name.

Drag a title bar to any edge or between panes. Hold Ctrl to float a pane or press Esc to cancel. The chevron collapses a pane in place. The arrow beside Close switches between floating and the last dock. With that arrow focused, press an arrow key to choose a dock. Drag a divider or use its arrow keys to resize. Resize floating panes from the lower right. **SJ Paint tools > Reset viewports to default** restores placement and sizes.

- Click a History step or use the up and down arrows. A new edit replaces the steps you undid.
- Star a brush or filter to keep it in Favorites. Use the list in Favorites to pin other SJ commands.
- Brush settings adjusts the selected SJ brush for this session. Choose **Edit and save brush…** to keep a preset. Tool options follows the active tool.
- Drag in Navigator to pan. Use Transform to move, resize, rotate or flip a selection.

**Selecting and filling**

- Magic wand with add and subtract modes.
- Magic select (uses local AI).
- Line art fill, which fills up to line art and can close small gaps.

**Layers and history**

- Layer names and layer opacity.
- Blend modes, alpha lock and clipping.
- Layer masks and layer groups.
- Drag layers to reorder them.
- History panel: click a step to go back to it.

![The Layers panel with a group, and the History panel](docs/panels.png)

**Adjustments and filters**

The SJ menu has 78 adjustments and filters. They work on the selection when one is active. Otherwise they work on the active layer. Line art from scan is the exception: it needs no selection and adds its result as a new layer.

| To do this | Choose a group | Try |
| --- | --- | --- |
| Recover shadow detail or correct a color cast | Tone, Color | Levels, Curves, Shadows and highlights, Color balance |
| Recolor artwork or remove a background color | Color | Gradient map, Replace color, Color to alpha |
| Turn a scanned drawing into line art on a transparent layer | Color | Line art from scan |
| Soften the background or clean up a scan | Blur, Retouch | Iris blur, Tilt shift, Dust and scratches, Denoise |
| Add a border or cast a shadow | Layer style | Outline, Drop shadow, Vignette |
| Change the geometry | Transform, Distort | Perspective, Offset, Twirl, Kaleidoscope |
| Make a print or drawing effect | Artistic, Texture | Halftone, Pencil sketch, Film grain, Canvas weave |

Click **Before** to sample a color in Replace color or Color to alpha, or to position a distortion with a center control. For fine detail on large images, filters such as Blur and Pixelate offer **Actual pixels**.

**Line art from scan** makes the paper transparent and keeps the lines on a new layer above the scan. The scan keeps its pixels and is hidden unless you clear **Hide the original**, and Undo brings it back together with the removal of the new layer. Threshold sets how dark a mark must be to count as a line, Softness how gradually faint marks fade out, and Even out paper how much uneven lighting and shadows are followed. Set Thickest line to the width of the widest line, in pixels. Line color keeps the color of the lines or makes them black.

![Gradient map preview on Night Toil](docs/adjustment.png)

**Apply to a copy and hide the original** keeps the original layer in the Layers panel. Undo restores its visibility and removes the copy in one step. You can cancel while a large filter runs. **Use last settings** recalls the last values you applied with that filter during this session.

**Pixel art**

- Pixel pen with a pixel perfect option.
- Pixel scale.

![A small sprite drawn with the pixel pen](docs/pixel-art.png)

**Audio**

- Open **SJ Paint tools > Audio > Crunch recorder** to record a sound, distort it, save a WAV file or stamp its waveform on the picture. To pin it, open **Customize the SJ bar** and check **SJ bar** or **Quick bar** beside Crunch recorder.

**Files**

- New layered drawings default to `.sjpaint`. This keeps hidden layers, opacity, masks, groups and blend modes editable. Choose **Save .sjpaint** from an export warning to keep them.
- Opens PSD, OpenRaster (ORA) and ICO files. Exports PSD, ORA and ICO. An ORA export lists what the format cannot keep before it saves.
- Vectorize to SVG.

**Local AI**

- AI upscale enlarges the picture 2x or 4x with a local model that redraws detail. The maximum image area is 1024 × 1024 pixels for 2x and 512 × 512 for 4x.
- Remove background, Object select and Generative erase, with no account. See [Set up local AI](#set-up-local-ai).

**Platform**

- Linux support.
- SJ Paint checks GitHub for a newer release at startup and every 4 hours while it is open. An **Update available** button appears at the right end of the menu bar. **Remind me later** closes only the dialog, and **Skip this version** waits for the next release. **File > Check for updates** and About check by hand. Settings turns the automatic checks off.

## License

[MIT](LICENSE). Third-party and model notices are in [ATTRIBUTION.md](ATTRIBUTION.md). Report vulnerabilities as described in [SECURITY.md](SECURITY.md).
