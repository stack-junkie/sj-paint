# Paint parity audit

Audit date: 2026-12-01, SJ Paint 0.3.3. Goal: SJ Paint should feel like Microsoft Paint on Windows 11, with SJ extras on top.

## Evidence and limits

- SJ Paint: source read, plus the editor run in headless Chromium (screenshots of the main window, menus and dialogs in both themes). The packaged desktop app was not run.
- Microsoft Paint: nobody ran Paint for this audit. Claims come from three places, marked per row:
  - **Notes**: Microsoft release notes and Insider blog posts.
  - **Recorded**: earlier observations of Paint 11.2605.81.0 already recorded in `PARITY.md`.
  - **Recall**: reviewer memory or old shortcut lists. Treat as a to-check item, not a fact.
- Sizes: S is under a day, M is a few days, L is a week or more or needs side-by-side work on a Windows machine.

## 1. Already close

These match Paint in structure and behavior as far as the evidence goes.

- Window layout: menu row (File, Edit, View, save, undo, redo, settings), ribbon groups (Selection, Image, Tools, Brushes, Shapes, Colors, Layers), status bar with position, selection size, canvas size, file size and zoom controls.
- Tools: pencil, fill, text, eraser, color picker, magnifier. Right button draws with Color 2. Square eraser and right-button color replacement match recorded Paint pixels.
- Brushes: the same nine names as Paint. Shapes: the same 23, with outline and fill style menus in Paint's order.
- Shapes stay editable after release with move, resize and rotate handles. Escape cancels, clicking away commits, one Undo removes the shape. (Recorded)
- Selections: rectangle, free-form, select all, invert, transparent selection, delete, move, resize, free rotation, crop. Escape and Undo behavior matches recorded Paint.
- Canvas resize by eight handles with a live outline and size readout. (Recorded)
- Image: crop, rotate 90/180, custom rotate, flip, resize and skew, image properties with units and Default size.
- Layers: add, duplicate, merge down, reorder, show/hide, delete, background color and hide background, copy visible layers.
- Shortcuts decoded from Paint's own resources: Ctrl+Shift+N, Ctrl+H, Ctrl+Shift+PageUp/PageDown, Ctrl+Shift+Delete, Ctrl+Shift+X, Ctrl+1, Ctrl+0, Ctrl+PageUp/PageDown, Ctrl+R, Ctrl+G, Ctrl+T, Ctrl+E, Ctrl+W, F11, tool keys P E B I T Z S, Ctrl+Shift+B, Ctrl+Shift+H, Ctrl+Shift+C.
- Files: PNG, JPEG, BMP, GIF, and the tested `.paint` project variant. Save, Don't save, Cancel prompt. Flatten warning when saving layers to an image.
- Paste now lands in view and the first paste grows the canvas (0.3.2).

## 2. Attempts that do not yet feel like Paint

Ordered by how much a Paint user would notice.

| # | Area | Paint | SJ Paint now | Work to close | Size | Source |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Size, opacity and tolerance controls | Vertical sliders on the left edge of the canvas, with a live preview while dragging | A horizontal bar under the ribbon with a slider and number box | Move the controls to a left rail, add live brush preview. Covers issue #9 | M | Notes |
| 2 | Text box | Movable and resizable while typing. Can be rotated with a handle (2026) | Fixed where you clicked. Browser resize grip only. An extra "Apply text" button | Give the text draft the same frame, handles and rotation as pending shapes. Covers issue #5 | M to L | Notes, issue #5 |
| 3 | Color 1 and Color 2 | Shift+click a swatch sets Color 2. Clicking Color 1 or Color 2 selects which one the palette changes | Clicking Color 1 or Color 2 opens Edit colors. Right-click a swatch sets Color 2 | Add Shift+click. Make Color 1/2 selectable targets. Keep right-click as an extra | S | Notes for Shift+click, Recall for the rest |
| 4 | Brush look | Paint's own textures | Independent approximations for all nine brushes | Side-by-side strokes on Windows per brush, then tune. Never copy Microsoft assets | L | Recorded as unverified |
| 5 | Ctrl+Plus and Ctrl+Minus | Change brush or outline width by 1 px | Zoom in and out | Rebind. Zoom keeps Ctrl+PageUp/PageDown and Ctrl+wheel | S | Recall (old Microsoft list) |
| 6 | Text shortcuts | Ctrl+B, Ctrl+I, Ctrl+U format text while typing | Not handled inside the text box. Ctrl+I outside text inverts colors | Route the three keys to the text session when it has focus | S | Recall |
| 7 | Right-click menu | Context menu on the canvas and on a selection (cut, copy, paste, crop, rotate, flip, invert, generative erase and so on) | No context menu | Add one menu built from existing commands | M | Notes for generative erase entry, Recall for the rest |
| 8 | File menu | Recent files, Import to canvas, Save as with a format list, Save as project, Print, Share, Set as desktop background, Exit | New, Open, Open project, Save, Save as, Save as project, Print, Image properties | Add Recent, move "Paste from file" to File as Import to canvas, add Exit and F12. Share and wallpaper are optional platform work | M | Notes for Import and Save as project, Recall for the rest |
| 9 | Save as | Native file chooser straight away, format picked there | In-app dialog for name and type first | Go straight to the native chooser on desktop | S to M | Recall |
| 10 | Rulers | Ruler bars along the top and left of the workspace | Numbers drawn on top of the canvas | Real ruler bars that track scroll and zoom | M | Recall |
| 11 | Gridlines | Shown at normal zoom | Only a pixel grid at 400 percent and above | Draw a grid at every zoom level | S | Recall |
| 12 | Layers panel look | Thumbnails only, add button on top, right-click menu per layer, Background tile at the bottom | Thumbnails with names, a row of action buttons, opacity slider, up and down buttons | Restyle toward thumbnails plus context menu. Keep names and opacity as extras behind the menu | M | Notes |
| 13 | Color picker tool | Returns to the previous tool after a pick | Stays on the picker | Restore the previous tool after a pick | S | Recall |
| 14 | Selection outline while moving | Hidden during move, resize and rotate (2026) | Always drawn | Hide the frame during the gesture | S | Notes |
| 15 | Strokes from outside the canvas | A stroke can start just outside the canvas edge (2026) | Pointer input starts only on the canvas | Accept pointer down in the workspace margin | M | Notes |
| 16 | Ctrl+drag a selection | Copies it | Moves it | Add copy on Ctrl+drag | S | Recall |
| 17 | Eraser transparency | Adjustable (2026) | Full erase only | Add the slider with item 1 | S | Notes |
| 18 | Opacity scope | Pencil and brush only | Every brush, shapes and fill | Decide: keep as an extra or restrict | S | Notes |
| 19 | Settings | A page with theme: light, dark, system. Default follows Windows | A dialog with dark and light. Default dark | Add "Use system setting" and make it the default | S | Notes |
| 20 | Copy to other apps | Opaque result | Erased or transparent areas arrive as black in apps without alpha support (likely cause of issue #4) | Reproduce on Linux, then decide how to flatten clipboard images | S to M | Issue #4, not yet reproduced |
| 21 | Zoom box | Presets plus a typed custom value | Presets only | Make the zoom box editable | S | Notes |
| 22 | Text rendering | DirectWrite metrics | Chromium text layout | Compare on Windows. Likely never pixel-identical | L | Recorded as unverified |

## 3. In Paint, missing here

- Paint AI features that the owner excluded on purpose: Image Creator, Cocreator, Generative fill, Sticker generator, Coloring book, Restyle. These need a Microsoft account or Copilot+ hardware in Paint.
- More than one window at a time. SJ Paint holds a single-instance lock. (Recall)
- Share and Set as desktop background. (Recall)
- Thumbnail view while zoomed in. (Recall)
- Hidden layers and other `.paint` variants. No Paint sample has shown how they are stored.
- Animated GIF, HEIC and ICO handling. Whether Paint handles these today is unverified.

## 4. SJ Paint extras (not in Paint)

- Linux desktop support, with a `.deb` and a per-user installer.
- `.sjpaint` layered projects that keep hidden layers and layer opacity. Legacy `.linuxpaint` import.
- Layer names and rename (F2). Layer opacity.
- Opacity for every brush, shapes and fill.
- Local AI with no account, no credits and no Copilot+ hardware: remove background, object select, generative erase. Object select with include and exclude points and alternative masks.
- Right-click a swatch to set Color 2. Ten saved custom colors.
- "Scale image pixels" option in Resize.
- Pan with the middle button or Alt+drag.
- Keyboard resizing of the canvas from its handles.
- Wider TIFF import (grayscale, palette, 1/2/4-bit, PackBits, LZW, Deflate) and TIFF and WebP export. Whether Paint saves these is unverified.
- Installed-font picker on Linux.
- "Unsaved changes" label in the status bar.
- Open issues that would add more: #8 (ibis-style airbrush), #9 (brush preview).

## 5. Check on real Paint before building

Each of these is a five-minute look on a Windows machine and decides work listed above.

1. Does clicking Color 1 or Color 2 select it as the palette target?
2. What do Ctrl+Plus and Ctrl+Minus do today?
3. Does the color picker switch back to the previous tool?
4. Full File menu and the Save as format list.
5. Gridlines and rulers at 100 percent.
6. Right-click menu contents on the canvas, on a selection and on a layer.
7. Pasting an image larger than the canvas into a document that already has edits.
8. Ctrl+I and Ctrl+Shift+I outside the text tool.
9. Can two Paint windows be open at once?

## 6. Suggested order

1. Quick wins that need no checking: hide the selection frame while moving, system theme. (Shift+click swatch, F12 and Ctrl+B/I/U in text shipped in 0.3.3.)
2. The Windows checks in section 5, then the small items they unlock.
3. Left-rail sliders with live preview (items 1 and 17, issue #9).
4. Movable, resizable, rotatable text box (item 2, issue #5).
5. Context menus and File menu (items 7 and 8).
6. Rulers, gridlines and the layers panel restyle.
7. Brush tuning against Paint, one brush at a time.
