# Changelog

Changes are grouped by version. A new heading says Unreleased until its release, when it gets the release date. A version that was never released on its own says which release included it.

## [0.36.0] - 2026-12-30

- Turn and reset the drawing view. Add movable perspective guides, optional snapping and project storage for vanishing points.
- Add adjustment layers with linked previews and editable vector lines with a crossing eraser. Save both in .sjpaint. Flatten adjustment layers for other formats.
- Record a time-lapse with an optional excluded layer. Keep frames in recovery drafts and export a WebM from File.
- Add Normal airbrush and reuse blur filters between stamps.
- Preview gradients on large canvases, allow cancellation during the fill and reuse blank layer memory when dropping a transformed Select All.
- Document how SJ Paint tools are grouped. Measure startup and allow drawing benchmarks at a chosen brush size.

## [0.35.1] - 2026-12-30

- Reduce undo memory for long strokes by keeping the changed parts of each tile. The same change applies to layer masks.
- Record a series of filters under SJ Paint tools > Filter actions. Run it on another picture and undo it in one step.
- Improve selection dragging, resizing and rotation on 4,000 × 3,000 pictures.
- Toggle SJ panes beside Layers. Collapse a pane in place and reopen it at its previous size. Dock positions, sizes and collapsed panes are remembered.
- History shows numbered edits with Undo and Redo. Click a step or use the arrow keys to return to it.
- Search Brushes and Filters, star brushes and commands in Favorites, and adjust the active tool in Brush settings or Tool options.
- Pan and zoom from Navigator. Use Transform to position, resize, rotate or flip a selection.
- Adjust SJ brush pressure and tilt in Settings. Try a stroke in the test pad without marking the drawing.
- Keep the visible part of the picture and stroke tiles in memory on images of 12 megapixels or more to reduce the delay before the first mark.
- Skip blank layer copies when moving an entire layer or selecting transparent pixels with the Magic wand.
- Pull requests can run the drawing checks affected by their changes. Main and manual builds still run the complete suite.

## [0.35.0] - Included in 0.35.1

- Record a series of filters under SJ Paint tools > Filter actions. Run it on another picture and undo it in one step.
- Improve selection dragging, resizing and rotation on 4,000 × 3,000 pictures.
- Toggle SJ panes beside Layers. Collapse a pane in place and reopen it at its previous size. Dock positions, sizes and collapsed panes are remembered.
- History shows numbered edits with Undo and Redo. Click a step or use the arrow keys to return to it.
- Search Brushes and Filters, star brushes and commands in Favorites, and adjust the active tool in Brush settings or Tool options.
- Pan and zoom from Navigator. Use Transform to position, resize, rotate or flip a selection.
- Adjust SJ brush pressure and tilt in Settings. Try a stroke in the test pad without marking the drawing.
- Keep the visible part of the picture and stroke tiles in memory on images of 12 megapixels or more to reduce the delay before the first mark.
- Skip blank layer copies when moving an entire layer or selecting transparent pixels with the Magic wand.
- Pull requests can run the drawing checks affected by their changes. Main and manual builds still run the complete suite.

## [0.34.1] - Included in 0.35.1

- Toggle SJ panes beside Layers. Collapse a pane in place and reopen it at its previous size. Dock positions, sizes and collapsed panes are remembered.
- History shows numbered edits with Undo and Redo. Click a step or use the arrow keys to return to it.
- Search Brushes and Filters, star brushes and commands in Favorites, and adjust the active tool in Brush settings or Tool options.
- Pan and zoom from Navigator. Use Transform to position, resize, rotate or flip a selection.
- Adjust SJ brush pressure and tilt in Settings. Try a stroke in the test pad without marking the drawing.
- Keep the visible part of the picture and stroke tiles in memory on images over 16 megapixels to reduce the delay before the first mark.
- Skip blank layer copies when moving an entire layer or selecting transparent pixels with the Magic wand.
- Pull requests can run the drawing checks affected by their changes. Main and manual builds still run the complete suite.

## [0.34.0] - Included in 0.35.1

- Toggle SJ panes beside Layers. Collapse a pane in place and reopen it at its previous size. Dock positions, sizes and collapsed panes are remembered.
- History shows numbered edits with Undo and Redo. Click a step or use the arrow keys to return to it.
- Search Brushes and Filters, star brushes and commands in Favorites, and adjust the active tool in Brush settings or Tool options.
- Pan and zoom from Navigator. Use Transform to position, resize, rotate or flip a selection.

## [0.33.0] - 2026-12-30

- Zoom and pan Before and After together in filters and Vectorize to SVG. Expand gives the previews more room and moves settings to the side on wide windows.
- Zoom, pan and expand the previews in Edit brush, Crunch recorder, Remove background and generated images.
- Double-click a layer name to rename it. Rapid clicks on the visibility eye only toggle visibility.
- Object select pins stay small at every zoom. Drag a pin to move it, or select it and press Delete.
- Ctrl+mouse wheel zoom keeps the same spot under the pointer.

## [0.32.3] - Included in 0.33.0

- Double-click a layer name to rename it. Rapid clicks on the visibility eye only toggle visibility.

## [0.32.2] - Included in 0.33.0

- Object select points stay small as you zoom. Drag a point to move it, or click it and press Delete to remove it.

## [0.32.1] - Included in 0.33.0

- Ctrl+mouse wheel keeps the point under the pointer in place as you zoom in and out.

## [0.32.0] - 2026-12-20

New SJ Paint tools:

- Quick menu: a round menu at the pointer with favorite brushes, recent colors, zoom and view commands. Set its key or mouse button in Custom shortcuts, or open it from the SJ menu.
- Holding the Color picker shows the new color beside the current one, also over the Reference window. Escape keeps the current color, and Swap with the previous color goes back to the one before the last pick.
- 32 new SJ brushes: webs, fur and curves that join a stroke to its earlier parts, shapes that fill or cut out what you outline, rings and fans on a grid, and cutout stamps.
- 19 more SJ brushes: two clone brushes with a source spot you pick, and brushes that sharpen, tint, reduce colors, make a mosaic, push whole pixels, smudge with scatter or added color, and paint normal maps. Custom shortcuts can have a key for the clone source.
- 21 more SJ brushes, 953 in all: feathered mixers, a one-sided shader, water that loosens, lifts or drips on paint, a bumpy plaster roller, pixel lines and shapes, a line with an arrowhead, a stem with a leaf, a goat and a chili pepper.
- The brush editor has new settings, such as an end that thins out or draws a mark where the stroke stops, and a flat tip or separate drops for watercolor.
- Choose Transparent as Color 1 or Color 2 to erase with the tip and texture of the current SJ brush.
- With Snap shapes you can keep holding to resize and turn the shape. A slightly unsteady hand no longer restarts the wait. The switch is also on the SJ bar with an SJ brush, and it is remembered.
- Add colors > Color picker in SJ Palette adds colors by clicking the picture, until Done or Escape.
- Add colors > Matching colors suggests complementary, analogous and triadic colors for Color 1. Empty slots can separate groups of swatches.
- Palette from picture, Enter or paste colors and Import palette have an Order menu. By color puts grays first, then each color from dark to light, with reds first and pinks last. Custom lets you drag swatches and whole rows into your own order, or move them with the arrow keys. As found keeps the original order. Palette from picture starts with By color, except in Detect swatches.
- Arrange colors… in the SJ Palette ••• menu changes the order of a saved palette in the same way. Undo palette edit brings the old order back.
- Detect swatches shows its colors in order below the picture. Excluding or adding a swatch keeps a custom order.
- The preview shows the first 200 colors instead of 80.
- Undo palette edit goes back several steps.

Faster:

- Zoom blur and Spin blur are several times faster.
- A large lasso fill or erase shows progress and can be canceled.
- Polygons finish sooner on large pictures, and copying one holds up the window for less time.
- Inverting a selection, free-form selection, pasting, masks and clipping finish sooner on large pictures.
- Gradients on very large pictures show progress and can be canceled.
- Long strokes on large pictures have shorter pauses.

Fixed:

- Make shades and Add colors in SJ Palette keep shades true to the original color. Lighter shades no longer turn neon or bubblegum pink, and darker shades no longer look more vivid than the original. A wide range stops at a very dark and a very light tint of the color. Grays still reach pure black and white.
- Retry after a palette could not be saved no longer repeats the edit or undoes a second step.

## [0.31.0] - Included in 0.32.0

New SJ Paint tools:

- Hide panels, in the View menu, hides the ribbon, bars, panels and status bar so only the canvas shows. Escape, a button or the same command brings them back, and Custom shortcuts can run it.
- Mirror view, in the View menu, shows the picture turned over left to right while the file, the undo history and everything saved or copied stay as they are. Custom shortcuts can run it, and the app always starts unmirrored.
- Reference window, in the SJ menu: a floating or docked panel that shows a picture from disk beside the drawing, with zoom, move, Fit and 100%. The color picker can take colors from it.
- Lasso fill and Lasso erase fill or clear the area of a freehand outline when the button is released.
- Line art from scan makes the paper of a scanned drawing transparent and puts the lines on a new layer above the scan, as one undo step. The scan is hidden unless Hide the original is cleared.
- Layer and group rows can have one of seven color tags, from their right-click menu. Tags are saved in the project and change no pixels.
- OpenRaster (.ora) files open and save with layers, groups, visibility, opacity and blend modes. Export lists what the format cannot keep, and opening reports any change it had to make.

Faster:

- Drawing and dragging shapes, text, the eraser, gradients, brush outlines and selections redraws only the part that changes.
- Magic wand, Fill, Line art fill and Invert selection take less time. On large pictures they show progress and can be canceled.
- Most SJ brushes start and follow the pointer sooner on large pictures.
- Saving as GIF, PSD, Paint, BMP, TIFF and JPEG, and turning, flipping, resizing and inverting a large picture, hold up the window far less.
- Undo history keeps only the pixels an edit changes, so it holds more steps in the same memory.

Fixed:

- Selection frames and handles, the magic wand outline, the lasso line, symmetry lines, rulers, the pixel grid and the handles of shapes stay sharp when the picture is zoomed in.
- Canceling Pixel scale leaves a floating selection and the undo history as they were.

## [0.30.0] - Included in 0.31.0

- Very large pictures can be pasted, opened and saved. A picture can have up to 268 million pixels, such as 16384 x 16384, and up to 65535 pixels on a side. How much all layers may hold together depends on the computer's memory.
- Opened files can be up to 1 GiB and SJ Paint projects up to 500 MiB. Saving or opening a larger project is refused with a message.
- Saving a picture that is too long for JPEG, WebP or PSD shows a message. Before, part of a JPEG or WebP could be cut off without one.
- Select all, deselect, undo, dropping a paste and layer changes are faster on large pictures, because only the layer that changes is copied.
- The newest edit can always be undone and every undo can be redone, also when they are larger than the undo memory.
- Large pictures are drawn only where they are on screen. Moving a selection on one is faster and takes far less graphics memory.
- Brush strokes on large pictures start with a shorter pause.
- Recovery copies no longer encode layers that have not changed, and wait longer after a copy that took long.
- Saving a project no longer encodes it on the drawing thread, so the window freezes for less time. The file holds the drawing as it was when Save was chosen.
- A recovery copy asked for while another is being written starts as soon as that one ends.
- Drawing after a flip, rotation or skew lands where the pointer is.
- Turning a selection and then choosing Select all or Deselect no longer changes pixels it should keep.
- When there is not enough memory for an edit or a save, SJ Paint says so and leaves the drawing, selection and undo history as they were. A jump of several steps in History stops at the last step that fits. Before, cancelling a stroke could empty the layer.

## [0.29.2] - Included in 0.30.0

- The default canvas size in Image properties appears at once on Windows. Reading the screen size took several seconds the first time.

## [0.29.1] - Included in 0.30.0

- A docked panel fills the dock again when the panel beside it floats or closes. After the divider between them had been dragged, Layers could stay at part of the height with empty space below it.

## [0.29.0] - 2026-12-18

- The File menu has a Recent entry under Open project. Pointing at it, clicking it, or pressing Enter or the Right arrow opens a list of the nine files opened or saved most recently, newest first. Files with the same name also show their folder. Left arrow or Escape closes the list. Picking a file opens it and asks about unsaved changes first, the same as Open. A file that was moved or deleted shows a message and leaves the list. Recent is disabled until there is a file to list, and the list is kept between sessions.

## [0.28.0] - Included in 0.29.0

- Custom shortcuts: choose the key, key combination or mouse Back or Forward button that switches to a tool or brush. Open SJ Paint tools > Custom shortcuts…, add as many as you like, and use Reset to defaults to go back. Any tool, shape, Paint brush or SJ brush can have one, including custom brushes. Ctrl or Shift pressed by itself also works, for mouse software that makes a side button press one of them.
- While held is a choice for each custom shortcut. With it on, the tool is in use only while the key or button is down, and letting go brings back the tool from before.
- The built-in tool keys B, T, I, Z, P, E and S are the starting list, and each one can be changed or removed. A custom shortcut wins over a built-in command that uses the same keys.

## [0.27.0] - Included in 0.29.0

- 662 new SJ brushes, for 881 in all: 109 in Line, 63 in Dry media, 192 in Paint, 61 in Spray and light, 77 in Surface and print, 83 in Motifs and place, 61 in Revise and 16 in Construct and move. They are rebuilt from a catalog of 887 brushes in Krita, MyPaint, Infinite Painter, Clip Studio Paint, GIMP and Harmony. Catalog brushes that paint the same share one brush.
- The new brushes include graphite grades from 4H to 8B, G nib and fountain pens, charcoal, chalk, watercolor washes, oils and acrylics that run dry, hair, grass, clouds, lace, screentones, blending stumps and kneaded erasers.
- The shape Outline menu lists SJ brushes by family and draws each sample as it comes on screen.
- Thin soft brushes draw a line at small sizes, where a tip narrower than a pixel could leave nothing.
- Printed patterns have smooth edges when they are scaled or turned: halftone dots, diagonal bands, crosshatch, newsprint, quilt diamonds, herringbone, koi scales, cable knit, basket weave and brick. Brushes made before this version use them too. Herringbone and Basket weave paint a little lighter at some strengths.
- A tile in Browse types shows one of the new brushes of its type. A type with no brush yet is still marked "none yet": Sharpen, Clone, Normal map, Path memory and Shape builder.
- Cards in the Brush library keep room for the whole brush name at every preview size.
- Moving to a brush type with the keyboard no longer leaves its tile under the family heading.

## [0.26.0] - 2026-12-18

- The Brush library is a larger window sorted by what a brush does. Eight families are listed on the left: Line, Dry media, Paint, Spray and light, Surface and print, Motifs and place, Revise, and Construct and move. A family shows its brush types as chips, such as Graphite or Halftone, and a chip narrows the brushes to that type. The 34 old groups are gone from the list, and their names still work in search.
- Custom brushes have their own entry near the top of the list, beside Favorites and Recent. Recent keeps the last 16 brushes.
- Legacy SJ brushes lists every brush made before the library was sorted. Each one is also under its family and type.
- Search finds brushes by type, family and everyday words such as monoline, lineart, haze, screentone and water colour.
- A Preview size slider makes the brush previews larger. At larger sizes the name sits above the stroke so the stroke gets the full width. The app remembers the size.
- Browse types shows a tile for every brush type, grouped by family. A type with no brush yet is marked "none yet".
- Pointing at a brush shows its family, its type and what that type is for.
- The library reopens on the family and type last looked at. Previews are drawn as they scroll into view, so opening stays quick as the library grows.

## [0.25.1] - Included in 0.26.0

- The sample stroke in the brush editor stays in view while you scroll through the settings.

## [0.25.0] - Included in 0.26.0

- Turning the mouse wheel over the Size or Opacity slider changes it by 1 per notch, which makes small sizes easy to set.

## [0.24.0] - Included in 0.26.0

- Halftone, Comic dots, bricks, weaves, checks and the other regular designs fill in as you paint over them, like the organic textures. Each pass moves the design to a new place and keeps its shape. They used to stay on one fixed grid.
- New place each pass is the default texture position for every texture. Fixed on picture still keeps a design lined up, and custom brushes saved with it keep it.

## [0.23.1] - Included in 0.26.0

- Streaky brush, Wood grain, Ink drag, Knife and other brushes whose texture follows the stroke keep long streaks along a shaky line. The streaks used to break into zigzags.
- A tip that turns with the stroke, such as Knife, no longer twists with every small wobble of the pointer, so the edge of the stroke stays even.

## [0.23.0] - Included in 0.26.0

- File has Check for updates, and About has a button for the same check. Both say when the app is up to date, when a newer version exists and when the check failed.
- The app checks again every 4 hours while it is open. Only the check at startup can open a dialog. Settings turns all automatic checks off.
- An Update available button stays at the right end of the menu bar while a newer version is known. Remind me later closes only the dialog, and a manual check shows a skipped version again.
- On the installed Windows version, Update and restart downloads and verifies the setup program, asks about unsaved drawings, installs the update and opens the new version. Canceling any step leaves the app and the drawing as they were. The portable version and Linux keep the verified download.

## [0.22.0] - Included in 0.26.0

- Gaps in organic brush textures such as paper, clouds, cracks, stone and wood fill in as you paint over them. Every stroke, and every time a stroke goes back over itself, puts the texture in a new place. Bricks, weaves, halftone and other regular designs stay lined up.
- In the brush editor, the texture position New place each pass is the default for organic textures. Fixed on picture keeps the texture still, as before. Custom brushes with an organic texture that was fixed on the picture now use the new default.
- With the texture position Moves with tip, each stamp cuts only its own paint, and the stamps show different gaps.

## [0.21.0] - 2026-12-17

- Sprig brushes grow more gradually. A vine starts as a thin, pale shoot at the pointer and fills out over about five brush sizes. The Taper setting changes the distance.
- With a sprig brush the pointer is the outline of a sprig instead of a circle. It turns with the stroke and follows brush size, tip size and zoom.

## [0.20.0] - Included in 0.21.0

- Drawing stays quick on large pictures with many layers. Starting and finishing a stroke no longer copies or compares every layer, and only the painted area is redrawn. Saving a recovery copy no longer interrupts drawing.
- Brush textures no longer repeat in a grid. Cracks, stone, clouds and wood change across the picture, and pressure and speed change how much of a texture shows. Streaky brushes follow the stroke. Bricks, weaves and dithers keep their pattern. Custom brushes keep their settings, but their textures look different.
- Added 47 natural media brushes: thick paint, oils, acrylics, gouache, watercolor, ink wash, pastels, sponges, palette knives, particles, blenders, warp, dodge and burn. The brush editor shows only the settings that apply to the chosen effect.
- Added 18 sprig brushes that grow ivy, blossom, coral, chain and more along the stroke, tinted from the primary color.
- Pine needles, Ink drag and Pottery border moved to the Foliage, Print and Trim groups.
- A brush stroke that fails is taken back whole, so it can no longer leave paint that Undo cannot remove.
- The brush setting Tapered start is now called Taper.
- Importing a damaged CSS palette no longer freezes the app. Exported files no longer repeat their extension.
- Art filters use the same brightness formula as the other filters.
- Resetting the drawing defaults clears the saved choice, so later changes to the built-in defaults apply.
- Copies installed from a store leave updates to the store.
- Leftover temporary files from an interrupted recovery save are removed.
- Updated packaging tools to clear known security advisories.

## [0.19.0] - Included in 0.21.0

- Added local drawing recovery on Windows and Linux. Restore an interrupted drawing as an unsaved layered project, keep a copy for later or delete a specific copy. Settings can turn off automatic recovery.
- Settings now remembers a starting tool, brush, colors and drawing options. Save the current setup as defaults or reset to the original choices.
- SJ Palette shows eight recent colors with options to clear or disable color history.

## [0.18.0] - Included in 0.21.0

- Added 58 adjustments and filters for tone, color, blur, retouching, transforms, distortion, art and texture. All 77 effects have individual icons and can be pinned to either shortcut bar.
- Search SJ Paint tools and Customize shortcuts by task or name and narrow the list by group. The eight default shortcuts stay the same.
- Sample a color or place a distortion center in the preview. Inspect fine detail at actual pixel size, reset the controls or reuse the last settings for a filter.
- Apply a filter to a layer copy and hide the original in one undo step. Large filters run in the background and can be canceled. Filters respect selection boundaries and alpha lock.

## [0.17.1] - Included in 0.21.0

- New layered drawings default to .sjpaint. Exporting a flattened image or a Paint file without SJ layer settings keeps unsaved work open. Both warnings offer Save .sjpaint.
- Smudge keeps opaque paint opaque. Mirrored Splatter strokes match on both sides.
- The SJ bar starts with eight shortcuts. Crunch recorder stays under Audio and can still be pinned. Reset shortcuts restores both bars.
- Settings stays visible with many quick shortcuts. Customize keeps its buttons in view in small windows. The ribbon and shortcut bars scroll with the mouse wheel.
- Large brush previews and cursors no longer add scrollbars after Fit. Zoom controls stay on the right as the status text changes.
- Aligned SJ menu icons and improved dark theme contrast for the active layer and brush search.
- SJ Palette shows when it is open. Make brush from selection and Palette from picture have distinct icons. Settings has a gear and the zoom menu has a visible arrow.
- Brush search keeps Home and End in the search field. Down focuses the first result. Removing the last favorite keeps focus in the picker.
- Updated Electron, electron-builder and the archive reader used by local AI setup.

## [0.17.0] - Included in 0.21.0

- SJ tool badges now use the Stack Junkie website logo.
- Click the width or height in the status bar to resize the canvas in pixels. Enter applies both dimensions in one undo step. Esc cancels.
- Fixed left brush strokes turning into text drags after dragging across a docked palette. The canvas drop outline now appears only for files.
- Detect swatches in a picture or selection. Review rectangles and circles on the image, click to add or remove colors and keep the rows in SJ Palette.
- At startup, choose Download update, Remind me later or Skip this version. Settings can check for updates even when startup checks are off. SJ Paint verifies Windows and Linux packages before showing them in Downloads.
- File > About SJ Paint shows the logo, version and project credit.
- Drag Layers, History and both SJ Palette views into shared docks or float them. Resize panes with dividers, return to the last dock and reset the layout from SJ Paint tools.
- Add colors groups entry, file import and picture extraction. Make shades works in both views. Add to palette saves regular swatches beside the original. Use for brush applies a checked set independently of editing.
- Finish palette turns SJ Palette into a floating, resizable swatch window that docks on any edge. Drag to move colors in the builder, delete the highlighted swatch or replace a saved palette with confirmation. Undo palette edit restores the previous colors.
- SJ Palette saves named palettes, imports color sets and generates shades. Palette from picture now previews exact or representative colors and leaves the ribbon alone.
- The brush picker keeps search, All, Favorites and Recent visible. A category dropdown leaves more space for brush previews. Previews render in the background and are reused when you reopen or filter the list.
- Added 60 SJ brushes, 23 textures, custom tips from selections, two-tip brushes, palette sampling, recent brushes and subject search.

## [0.16.1] - 2026-12-13

- SJ brushes: a Clouds group with 11 cloud brushes on a new soft cloud puff tip, and 10 more texture brushes. A brush now has a Texture setting: paper, canvas weave, cloudy, fibers, halftone dots, cracks or stone. The library has 94 brushes in ten groups.
- Magic wand: the selected area is hatched and its edge is drawn, so it is clear which pixels are selected.

## [0.16.0] - 2026-12-13

- Undo: history keeps only what each step changed, so many more steps fit in the same memory.
- Paste: an image too large for the picture is offered at the largest size that fits. The picture memory limit is now 256 MiB.
- Layers: drag a layer to reorder it, including into and out of a group. The active layer is tagged "Painting here".
- Effects: the dialog says when the layer or selection has no paint for the effect to change.
- SJ brushes: the library grows to more than 70 brushes in nine groups, with search and favorites. New brushes include airbrushes, TV static, Blur and Smudge. The Pixel brush now paints hard squares on a grid, and Pixel pen is listed under Pixel.
- Updates: at startup the desktop app checks the GitHub releases and shows a notice with a Download button when a newer version exists. Nothing is installed automatically, and Settings turns the check off.
- AI upscale in the SJ menu: 2x or 4x for the whole picture with the local Swin2SR model, one undo step, all layers kept. Set up local AI now also downloads this model.
- Crunch recorder: record the microphone, play the sound back crushed with a live view, save it as a WAV file, and stamp the shape of the sound on the picture. The desktop app now allows microphone audio for the editor window only.
- Shapes: the Outline menu has a labeled SJ section, so a shape outline can be drawn with an SJ brush.
- SJ menu: an SJ Paint tools menu in the menu bar lists every SJ Paint tool by group.
- SJ bar: it now holds a short set of shortcuts, can dock under the ribbon or on the left edge, and has an icon size setting from 16 to 48 px. Adjustments and filters moved to the SJ menu.

## [0.15.0] - 2026-12-10

- Layer masks: hide parts of a layer without erasing them. Add a mask, paint on it to hide and erase to show, then invert, apply or delete it.
- Layer groups: put neighbouring layers in a group with its own visibility, opacity and name, and fold the group in the Layers panel.

## [0.14.0] - Included in 0.15.0

- PSD files: export the layers as a Photoshop document, and open 8-bit RGB PSD files with their layers.
- ICO files: export a Windows icon with the standard sizes, and open icon files.
- Pixel pen: draws whole cells with hard edges, with a pixel perfect option.
- Pixel scale: scales the picture by a whole number with hard pixel edges.
- Palette from picture: puts the picture's main colors in the custom colors.

## [0.13.0] - Included in 0.15.0

- History panel: a list of the undo steps by name. Click a step to go back or forward to it.
- Snap shapes: with the toggle on, hold still at the end of a pencil or brush stroke to turn it into a clean line, arc, triangle, rectangle, polygon, circle or ellipse.

## [0.12.0] - Included in 0.15.0

- Line art fill: a fill that does not leak through small gaps in the lines, with options to expand under the lines and to read the lines from all layers.
- Magic select: select an object, fill in the background behind it, and get the object back as a movable selection. Uses the optional local AI features.

## [0.11.0] - Included in 0.15.0

- Lock alpha: paint, fill and effects recolor what is on a layer without changing its shape.
- Clip: a layer shows only where the layer below it has paint.

## [0.10.0] - Included in 0.15.0

- Layer blend modes: multiply, screen, overlay and 13 more, set from an SJ control in the Layers panel. SJ Paint projects store them. Saving a Paint project warns that it cannot.

## [0.9.0] - Included in 0.15.0

- Gradient tool: drag from the first color to the second. Linear, radial and reflected types, with an option to fade to transparent.
- Symmetry for SJ brushes: left and right, top and bottom, four way, radial and kaleidoscope, with guides on the canvas.
- The SJ bar keeps its options and the Customize button in view when the tool list is wider than the window.

## [0.8.0] - Included in 0.15.0

- SJ brushes: a new tool with 30 brushes in six groups (ink, paint, dry media, spray, stamps and effects), chosen from a menu with stroke samples.
- Brush editor: change any brush setting, see a sample stroke and save the result as a custom brush.
- Stabilizer: smooths shaky strokes made with SJ brushes.

## [0.7.0] - Included in 0.15.0

- Vectorize to SVG: trace the picture or the selection into filled shapes and save an SVG file. Controls for colors, speck removal and smoothing, with a preview.
- Coloring book filter: turn the picture into black line art, with an option for transparent paper.

## [0.6.0] - Included in 0.15.0

- SJ filters: blur, motion blur, sharpen, add noise, pixelate, emboss, find edges, outline, drop shadow and vignette. They use the same before and after dialog as the adjustments.

## [0.5.0] - Included in 0.15.0

- SJ adjustments: brightness and contrast, hue and saturation, temperature and tint, black and white, sepia, threshold and posterize. Each opens a dialog with before and after previews.
- Reduce colors: bring the picture down to a chosen number of colors, from 2 to 256, with optional diffusion or pattern dither.
- Adjustments change the selection when there is one, otherwise the active layer.

## [0.4.0] - Included in 0.15.0

- SJ Paint tools have their own compact bar below the Paint ribbon. Customize chooses which tools show in it and which are pinned to a quick bar beside Save, Undo and Redo. View > SJ Paint tools bar shows or hides it.
- Magic wand, the first SJ Paint tool: click a color to select it. Options are tolerance, Contiguous, All layers, and New, Add and Subtract. Shift adds and Ctrl subtracts.

## [0.3.7] - Included in 0.15.0

- Copy and Cut give other apps the pixels as they look on the document background. Erased or empty areas no longer arrive transparent, which some apps showed as black.
- Pasting a copied image back into SJ Paint keeps its transparent areas. A document with a transparent background still copies transparent pixels.

## [0.3.6] - Included in 0.15.0

- The selection outline and handles are hidden while a selection is moved, resized or rotated.
- The app theme follows the system setting by default. Settings offers System, Dark and Light.
- The zoom box accepts a typed percentage from 12.5 to 800.
- File > Import to canvas places an image file on the canvas, the same as Edit > Paste from file.
- Brushes, the eraser, shapes and selections can start from the workspace just outside the canvas edge.

## [0.3.5] - Included in 0.15.0

- The text box can be moved by its border while typing.
- Handles on the text box resize it from any side or corner. The text rewraps.
- A rotate handle turns the text box to any angle. Hold Shift to snap to 15 degree steps.
- The Windows display size query for the default canvas size waits up to 30 seconds instead of 15.

## [0.3.4] - Included in 0.15.0

- Size, Opacity and Tolerance sliders moved to the left edge of the canvas. The bar under the ribbon now appears only for the Text tool.
- Dragging Size or Opacity shows the brush at its real size and opacity. A ring the size of the brush follows the pointer.
- The Eraser has its own Opacity slider. Below 100% a stroke fades pixels instead of clearing them.

## [0.3.3] - Included in 0.15.0

- Shift+click a palette color to set Color 2, as in Microsoft Paint. Right-click still works.
- Ctrl+B, Ctrl+I and Ctrl+U format the text being typed.
- F12 opens Save as. Ctrl+Shift+S still works.

## [0.3.2] - Included in 0.15.0

- Paste at the top-left of the visible canvas instead of the canvas origin, so a paste while zoomed or scrolled lands in view.
- Grow the canvas to fit the first image pasted into an untouched new document. Later pastes keep the canvas size. Paste, placement and growth cancel with Escape and share one Undo step.

## [0.3.1] - 2026-10-18

- Add a complete Linux x64 Debian package with an app-menu entry and icon, installable through the system package manager. Newer packages replace the app while preserving user settings and local AI assets.

- Add a complete per-user Windows Setup.exe with desktop/Start menu shortcuts and replacement of an existing installed copy. Keep local AI data and settings on update or uninstall, and require the app to close without forcing it to exit.
- Fix local AI setup rejecting valid compressed downloads, including the MI-GAN documentation required by Generative erase. Preserve decoded file size limits and SHA-256 verification.
- Activate selection dragging after Object Select Apply, preserving its mask and the previous tool when canceled.
- Replace the application icon with a blue palette and upright brush, with a large charcoal-and-blue SJ mark readable at desktop icon sizes.

## [0.3.0] - 2026-10-18

This release consolidates the unpublished 0.2.27 work.

- Keep interrupted text creation in one Undo transaction. Render preview and Apply through the same layer compositor, preserving multiline content, opaque text backgrounds, layer opacity, overlap and native caret editing.
- Add keyboard layer Rename, anchored canvas resizing, descriptive formatting controls and responsive status presentation.
- Add document-owned resolution, Properties units and Default, and file size from successful Open/Save operations. Preserve unknown resolution and legacy projects.
- Improve GIF palettes, dithering and LZW compression. Retain first-frame GIF import and documented TIFF/.paint profiles, with metadata round trips and useful unsupported-file errors.
- Confirm Linux Save As replacement explicitly before overwriting an existing file. Preserve destination bytes and document state on cancellation or failure.
- Add private local AI setup, progress, cancellation, background removal, object selection and erase previews with revision checks and Undo/Redo. Preserve working installations and recover from interrupted runtime setup without deleting orphaned attempts.
- Use full U2Net for new background-removal setup, MI-GAN for object erase.
- Exclude image creation, Cocreator, Generative Fill, Reimagine, stickers and coloring pages from commands and requests, and omit models used only by excluded capabilities from new setup.
- Retain ownership until helper/worker processes actually close, and keep AI usable when closing an unsaved drawing is canceled.
- Distinguish real verification successes, failures and skips. Document file compatibility and native comparison limits without claiming complete Microsoft Paint parity.

## [0.2.26] - 2026-10-16

- Import 8-bit BlackIsZero grayscale TIFFs with a declared unassociated alpha channel through the shared strip codecs, predictor and orientation mapping.
- Preserve exact decoded gray/alpha bytes and reject unsupported alpha, polarity and mixed-depth variants before pixel allocation. Add independent Pillow fixtures and public Open, Drop and Paste coverage.

## [0.2.25] - 2026-10-16

- Update held curves, lines, shapes and pending-shape resizing immediately when Shift changes, including without pointer movement. Preserve constrained geometry after mouse release.
- Include geometry-derived resize cursors from the unpublished 0.2.24 checkpoint and correct test fixture tool restoration.

## [0.2.24] - Consolidated into 0.2.25

- Match selection and pending-shape resize cursors to each handle's screen direction, including rotated frames.
- Preserve the active gesture cursor across redraws and restore hover/tool cursors through release, cancellation and capture loss.

## [0.2.23] - 2026-10-16

- Add an inline hue/saturation spectrum, value slider, color preview, Basic colors, Custom colors and Add color to Edit colors.
- Keep palette changes inside the dialog until accepted. Cancel, Escape and interrupted pointer capture preserve the document and saved palette; keyboard controls share the numeric color owner.
- Cache the fixed spectrum image and keep controls reachable in small windows.

## [0.2.22] - 2026-10-16

- Discover installed Windows and Linux font families through bounded, read-only desktop queries, reusing one catalog per app lifetime and preserving the standard list on failure.
- Keep live text selection and the current font when discovery finishes; defer list replacement while the font picker owns keyboard focus.
- Preserve literal font names containing commas or quotes in CSS. Browser font discovery uses only previously granted local-font permission and never prompts when choosing Text.

## [0.2.21] - 2026-10-16

- Add RGB and HSV channel editing with a color-model selector, synchronized hex input and dialog-local color ownership.
- Reject empty, malformed and out-of-range color values before accepting the dialog. Preserve exact color bytes when switching representations and retain hue through gray and black edits.
- Preserve live text selection and pending-shape styling when accepting colors; cancellation leaves colors, custom palette and document history unchanged.

## [0.2.20] - 2026-10-16

- Replace plain Outline and Fill dropdowns with selectable menus and independently rendered style previews, using the pinned Paint resource order and labels.
- Keep shape-style controls available in narrow windows and clamp shared menu placement inside short viewports.
- Preserve pending shapes and curve construction while changing styles, with menu keyboard navigation, focus return and existing cancellation/history behavior.

## [0.2.19] - 2026-10-16

- Expose checked Rulers and Gridlines states and a Status bar toggle in View, preserving pending drawings and keyboard zoom.
- Name each shared dialog from its current heading without changing its submit, cancellation or ownership behavior.

## [0.2.18] - Included in 0.2.19

- Render the background-removal preview through the document compositor, preserving background/layer context and matching the accepted display pixels.

## [0.2.17] - Included in 0.2.18

- Add optional offline background-removal previews using an externally configured U2NetP model and existing Python/ONNX Runtime. Apply changes only the active layer as one undoable edit; cancellation, document changes and invalid results cannot overwrite newer work.
- Keep local inference in a bounded hidden process with exact model verification, typed IPC, cancellation ownership and cleanup deadlines. Model weights and runtimes are not bundled or downloaded by the application.

## [0.2.16] - 2026-10-16

- Match decoded selection-menu labels and checked states, add selection-scoped Delete, and keep menu keyboard Delete from clearing an unselected layer.
- Show nine brush choices with independently rendered previews, retaining Pencil as its separate tool; align shape-style labels and outline order with resource evidence.
- Prevent tall desktop print output from being clipped by screen styles, isolate paper from the active theme, and clean up failed or concurrent print requests.

## [0.2.15] - Included in 0.2.16

- Cancel the browser default for a middle-button pan release, including release after cancellation or outside the canvas, so Linux selection-paste cannot overwrite a live text selection.

- Keep the displayed font size consistent with the accepted rendering value, including clamped and fractional input. Add resource-backed size presets, three alignment buttons and the Background fill label while preserving draft selection and keyboard focus.
- Import packed 1/2/4-bit grayscale and palette TIFF strips through the shared decoder, with padded-row bounds, explicit predictor limits and independent fixture validation.

## [0.2.14] - Included in 0.2.15

- Preserve custom-palette button identity and keyboard focus across color activation, dialogs and drawing previews. Expose text-formatting pressed states to assistive technology.
- Keep text selection and deliberate toolbar focus during viewport panning, including release and cancellation, so continued typing stays in the draft.
- Align tool-button and icon dimensions, text-control spacing and status metric text with decoded Paint resource definitions, retaining independently drawn artwork.
- Open 8-bit grayscale and palette TIFF images through the existing validated strip decoder, including supported compression, horizontal prediction and all eight orientations. Reject malformed palettes and unsupported channel variants before replacing the drawing.

## [0.2.13] - 2026-10-16

- Keep the initial curve segment straight and preserve Shift-constrained endpoints when the pointer is released and control-point editing begins.
- Focus newly created text immediately and preserve the text selection after pointer-operated formatting, palette and color-dialog actions, while retaining deliberate keyboard toolbar focus.
- Save TIFF with lossless LZW compression and horizontal prediction, preserving alpha and yielding between bounded strips so encoding does not monopolize the UI thread.

## [0.2.12] - 2026-10-15

- Enable Undo and show unsaved work for unfinished curves and polygons using the same pending-drawing state as close protection.
- Make Fit independent of scrollbars left by the previous zoom level.
- Match decoded Paint layer creation, ruler/grid/ribbon, 100% zoom and tool-selection shortcuts, preserving input and dialog ownership.
- Let the Windows verifier recognize its owned app's normal exit when Close has already stopped the inspector.

## [0.2.11] - Included in 0.2.12

- Match decoded Paint shortcuts for active-layer visibility (Ctrl+H), layer movement (Ctrl+Shift+PageUp/PageDown), layer deletion (Ctrl+Shift+Delete), crop (Ctrl+Shift+X), fit (Ctrl+1), and zoom (Ctrl+PageUp/PageDown).
- Preserve text-field and modal ownership of keyboard input; crop uses the document operation without touching the clipboard.
- Ignore extra Alt modifiers instead of falling through to Cut or other document commands; distinguish numeric keypad 1 from keypad navigation End.

## [0.2.10] - Included in 0.2.12

- Offer Save, Don't save and Cancel before New, Open or desktop close. Canceled or failed saves and intervening drawing edits retain the current document.
- Confirm exports that flatten editable layer state, retain the current format in Save As, and keep replacement dialogs from consuming earlier dialog events.
- Add strikethrough for live and committed text, including combined underline and strikethrough.
- Support Ctrl+Space to commit a pending selection or ordinary shape from the canvas controls.
- Initialize document layers and preview scratch surfaces consistently so shape commitment preserves preview edge pixels.
- Keep dirty reloads from being mistaken for window-close requests.

## [0.2.9] - 2026-10-15

- Save desktop documents back to their opened or last saved file without reopening the chooser, including files named Untitled.
- Adopt the actual filename chosen in Save As, retain the previous destination after cancellation, and prevent new documents from inheriting old save destinations.
- Honor Ctrl+S and Ctrl+Shift+S while typing text or editing a numeric control, while preserving local text-editing shortcuts.
- Keep destination paths in the native process behind bounded, format-specific handles; format changes and mismatched file signatures require a new destination.

## [0.2.8] - 2026-10-15

- Preserve pending text, shapes, curves, polygons and selections when panning ends or is canceled, including interrupted pointer capture and window blur.
- Composite held shapes, curve controls and polygon previews within their active layer so opacity and foreground occlusion match accepted pixels.
- Apply the same hidden-layer drawing rule to Fill, Text and Polygon as the other drawing tools.

## [0.2.7] - Included in 0.2.8

- Import supported classic TIFF images through Open, drag and drop and Paste from file, including native Paint LZW/predictor samples and transparent pixels.
- Preserve text wrapping, long words and leading spaces when applying a draft, and keep its editing transaction intact through Redo and the color dialog.
- Let Enter activate focused controls, retain layer focus through updates and reordering, and dismiss menus without canceling artwork or stealing another control's keys.

## [0.2.6] - 2026-10-15

- Match observed square erasing, continuous diagonal coverage and right-button Color 1 to Color 2 replacement while preserving alpha.
- Give the eraser its own size and cursor footprint, independent of brush opacity, and cancel interrupted strokes without stale history.
- Keep the eraser cursor aligned during zoom and scrolling, and retain fractional zoom presets in the dropdown.

## [0.2.5] - 2026-10-15

- Open and save the observed Microsoft Paint .paint project variant, preserving layer order, names, pixel transparency and separate canvas background.
- Add .paint to Open, Open project, drag and drop, Save As and format-preserving Ctrl+S on Windows, Linux and browser builds.
- Reject unsupported project variants and exports with hidden layers or layer opacity before replacing documents or writing output; retain .sjpaint for those states.
- Bound format parsing and decompression, and cancel delayed opens if the current drawing changes.
- Preserve newer drawing and text edits during delayed file operations, and keep subsequent Ctrl+S in the chosen raster format after Save As.

## [0.2.4] - 2026-10-15

- Rotate raster selections freely with an editable frame and a rotation control, including above the canvas edge.
- Preserve original selection pixels and masks through move, resize, rotate and flip operations; render and copy the transformed result from one shared geometry model.
- Match the observed crop history: accept transformed placement first, then record the crop as a separate undoable edit.

## [0.2.3] - 2026-10-15

- Preserve the complete selection session so Escape restores original pixels after moving or resizing a released selection.
- Match selection Undo/Redo and Enter retention, and restore the pending session if another document operation fails.
- Accept one-pixel-wide and one-pixel-high selections while treating a click without movement as deselection.
- Bind delayed Cut, Paste and Paste from file operations to their original editing target, preserving newer content if the drawing changes while they wait.

## [0.2.2] - 2026-10-15

- Keep newly drawn ordinary shapes editable after release, with move, resize and rotation controls.
- Update pending shape colors, outline, fill, thickness and opacity live; commit one drawing when starting another operation, keep it editable on Enter, and cancel it with Escape.
- Preserve layer order and opacity in pending previews, and settle pending artwork before file, clipboard and layer operations.

## [0.2.1] - 2026-10-15

- Show a live outline and pixel dimensions while resizing the canvas, with eight edge and corner handles.
- Preserve opposite edges and translate existing layers when resizing from the top or left; commit one undoable change on release.
- Cancel interrupted gestures cleanly, preventing stale brush or pending geometry state from bypassing undo and unsaved-change tracking.
- Show selection dimensions during rectangle selection and test held-pointer feedback, cancellation, zoom and history through the real UI.

## [0.2.0] - 2026-10-15

- Rename the app to Stack Junkie Paint (SJ Paint), with Windows as the primary platform and Linux support retained.
- Add a portable Windows x64 package and real hidden-window Windows verification.
- Update the bundled Electron runtime to 44.7.2 to address published runtime security advisories.
- Add a per-user Linux installer, app-drawer launcher and original SJ Paint icons.
- Save layered projects as `.sjpaint` while retaining import of existing `.linuxpaint` files.
- Keep the full Microsoft Paint appearance, feature and behavior baseline explicit; project-specific additions follow parity.

## [0.1.0] - 2026-10-15

- Add a local browser and Electron drawing editor with brushes, shapes, text, layers, and bounded undo history.
- Add rectangular and free-form selections, color inversion, transparent selection, image transforms, and editable project files.
- Add image import and export, a Linux desktop package, and background verification scripts.
- Document the differences from Microsoft Paint and the limits of verification.
