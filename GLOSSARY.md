# SJ Paint

A desktop drawing editor that matches Microsoft Paint, with its own additions on top.

## Language

**Paint**:
Microsoft Paint as shipped today on Windows 11. The reference for default behavior and layout.
_Avoid_: MS Paint baseline, reference app

**Paint feature**:
A tool, command or behavior that exists in **Paint**. It should work and feel the way it does there.
_Avoid_: parity feature, baseline feature

**SJ Paint tool**:
A tool, command or option that **Paint** does not have. It is labeled as an SJ Paint tool and kept apart from **Paint features** in the interface. Where each one lives is decided case by case.
_Avoid_: extra, extension, bonus feature

**SJ menu**:
The "SJ Paint tools" menu in the menu bar. It lists every **SJ Paint tool** by group and is always complete.
_Avoid_: extras menu, tools menu

**SJ bar**:
The bar of shortcuts to **SJ Paint tools**. It sits under the Paint ribbon or on the left edge of the workspace. The owner chooses its shortcuts, position and icon size.
_Avoid_: second ribbon, extras bar

**SJ brushes**:
The **SJ Paint tool** that paints with brushes Paint does not have. Paint's own brushes stay in the Brushes menu on the ribbon.
_Avoid_: extra brushes, custom brush tool

**Natural media brush**:
One of the **SJ brushes** that works out how paint, water, bristles, particles or light behave along the stroke, such as oils, watercolor, pastels and warp. Brushes with **Path memory**, filled shapes and grid marks are natural media too. The other SJ brushes stamp a tip or a **Sprig**.
_Avoid_: simulation brush, realistic brush

**Path memory**:
What a brush keeps of the stroke in progress, so it can draw lines from the newest point to earlier ones near it. It ends with the stroke. Most brushes that have one are in the **Brush type** of the same name.
_Avoid_: sketch brush, history brush

**Clone source**:
The spot in the picture that clone brushes copy from, set with a click. They read the active layer, or its **Layer mask** while that is being edited, as it was when the stroke began. All clone brushes share one clone source. It is forgotten when the picture is flipped, turned, cropped, scaled or replaced.
_Avoid_: sample point, stamp source

**Normal map brush**:
One of the **SJ brushes** that paints the direction of the stroke as a color, which a 3D program reads as the way a surface faces. It ignores Color 1 and Color 2.
_Avoid_: bump brush, tangent brush

**Sprig**:
One small drawn piece, such as a stem with several leaves, that a sprig brush stamps at each step. Sprig brushes build a stroke out of them.
_Avoid_: stamp, motif

**End mark**:
A tip that an SJ brush draws once, where the stroke stops, such as an arrowhead or a leaf. It points the way the stroke ends and follows the pointer while the stroke is being drawn.
_Avoid_: cap, stroke ending

**Pass**:
One trip of the brush over a spot. A stroke that comes back over its own paint starts a new pass there, and so does every new stroke. A texture lies in a new place on each pass, so a gap stays only where every pass left it. A texture set to Fixed on picture stays where it is.
_Avoid_: layer, coat

**Regular design**:
A brush texture with a repeating pattern, such as brick, canvas weave, halftone or a dither. A new **Pass** moves it whole, so it keeps its shape, and a stamp never turns it over. The other textures are organic.
_Avoid_: pattern texture, tiled texture

**Crunch recorder**:
The **SJ Paint tool** that records the microphone, plays the sound back crushed and distorted, and stamps the shape of the sound on the picture.
_Avoid_: audio recorder, deep fryer

**AI upscale**:
The **SJ Paint tool** that makes the whole picture 2x or 4x larger with a local model.
_Avoid_: enhance, super resolution

**Brush library**:
The picker for **SJ brushes**. It lists every SJ brush by **Brush family** and **Brush type**, with search, favorites, recent brushes and **Custom brushes**.
_Avoid_: brush menu, brush list

**Brush family**:
One of the eight top-level kinds of mark in the **Brush library**: Line, Dry media, Paint, Spray and light, Surface and print, Motifs and place, Revise, Construct and move. Every built-in SJ brush has one family.
_Avoid_: group, category

**Brush type**:
A kind of brush inside a **Brush family**, such as Graphite, Ballpoint or Halftone. Every built-in SJ brush has one type. A type has alternate names that search also finds.
_Avoid_: tag, subgroup

**Brush set**:
A named batch of SJ brushes with its own page in the **Brush library**. Its brushes are also found under their **Brush family** and **Brush type**. The only set is Legacy SJ brushes: the brushes made before the library was sorted into families. Newer brushes belong to no set.
_Avoid_: pack, collection

**Transparent**:
The **SJ Paint tool** that takes the place of a color in Color 1 or Color 2. **SJ brushes** erase with it, with their own tip, texture, size and opacity. Other tools keep using the last color.
_Avoid_: erase mode, clear color

**Matching colors**:
The complementary, analogous and triadic colors that the SJ Palette suggests for Color 1. None of them is in the palette until it is added.
_Avoid_: color harmony, color scheme

**Empty slot**:
A place without a color in a palette of the SJ Palette. It keeps groups of swatches apart and is not counted as a color.
_Avoid_: spacer, gap, separator

**Custom brush**:
An SJ brush made in the brush editor. It has no **Brush family** or **Brush type** and is listed under Custom in the **Brush library**.
_Avoid_: user brush, saved brush

**Quick bar**:
The owner's pinned **SJ Paint tools**, shown beside Save, Undo and Redo.
_Avoid_: favorites, shortcuts bar

**Custom shortcut**:
A key, key combination or mouse Back or Forward button the user assigned to a tool or brush. The list starts with the tool keys B, T, I, Z, P, E and S, which can be changed or removed like any other. With While held on, the tool is in use only until the key or button is let go.
_Avoid_: hotkey, key binding

**Quick menu**:
The **SJ Paint tool** that opens a circle at the pointer with favorite brushes, or recent ones when there is no favorite, recent colors, zoom and view commands. It opens from the **SJ menu** or with a **Custom shortcut**.
_Avoid_: radial menu, pie menu, popup palette

**Layer mask**:
A second surface on a layer. Where the mask is painted the layer is hidden, and the layer's own pixels are not changed.
_Avoid_: alpha mask, stencil

**Layer group**:
A named run of neighbouring layers with its own visibility and opacity. Groups do not contain other groups.
_Avoid_: folder, layer set

**Snap shapes**:
The **SJ Paint tool** that replaces a stroke of the pencil, a brush or an **SJ brushes** brush with the clean shape it resembles when the pointer is held still at its end. The shapes are a line, an arc, a line with corners, an ellipse, a triangle, a rectangle and other polygons of up to six sides. Moving while still holding resizes and turns the shape.
_Avoid_: draw and hold, quick shape, shape recognition

**Picker loupe**:
The **SJ Paint tool** that shows the color under the pointer beside the color in use while the Color picker's button is held. Letting go takes the color. Escape keeps the old one.
_Avoid_: magnifier, eyedropper preview

**Mirrored view**:
The **SJ Paint tool** that shows the picture turned over left to right while the picture stays as it is. It lasts until it is turned off or the app closes.
_Avoid_: flip, mirror mode
