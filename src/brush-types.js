// Brush families, brush types and the type of every built-in SJ brush.
// This module imports only the brush set files, which import nothing, so sj-brushes.js can import it.
import { BRUSH_SETS } from './brush-sets/index.js';

export const LEGACY_SET = 'Legacy SJ brushes';

export const BRUSH_FAMILIES = [
  'Line',
  'Dry media',
  'Paint',
  'Spray and light',
  'Surface and print',
  'Motifs and place',
  'Revise',
  'Construct and move',
];

// words: extra search words that find the type.
export const BRUSH_TYPES = [
  { name: 'Soft eraser', family: 'Revise', alias: 'kneaded', guide: 'Lift a highlight from a dry drawing in two or three passes. Keep tooth visible in the light.', words: '' },
  { name: 'Hard eraser', family: 'Revise', alias: 'cutout', guide: 'Cut silhouettes cleanly. Test small inside corners and the alpha left by a second pass.', words: '' },
  { name: 'Texture lift', family: 'Revise', alias: 'resist', guide: 'Break the edge of ink with a grain mask. Repeated erasing must share the paper coordinates.', words: '' },
  { name: 'Blur', family: 'Revise', alias: 'blur', guide: 'Average nearby colors to push a background out of focus. A large radius needs a halo across tile edges.', words: '' },
  { name: 'Sharpen', family: 'Revise', alias: 'unsharp', guide: 'Restore local contrast along a focal edge. Too much gain produces light rims.', words: '' },
  { name: 'Clone', family: 'Revise', alias: 'source stamp', guide: 'Copy detail from a named offset. Freeze the source to avoid feeding the new mark back into itself.', words: '' },
  { name: 'Normal map', family: 'Revise', alias: 'tangent normal', guide: 'Encode surface direction as color for a lit model. Normalize after blending and check the green-channel convention.', words: '' },
  { name: 'Dodge', family: 'Revise', alias: 'lift light', guide: 'Raise exposure selectively on a lit plane. Protect highlights with a tonal mask.', words: '' },
  { name: 'Burn', family: 'Revise', alias: 'darkroom burn', guide: 'Deepen a fold without a hard pigment edge. Repeated passes can clip saturated shadows.', words: '' },
  { name: 'Color replace', family: 'Revise', alias: 'recolor', guide: 'Repaint a local color while retaining boundaries. Check the tolerance on antialiased edges.', words: '' },
  { name: 'Tone adjustment', family: 'Revise', alias: 'shadow recovery', guide: 'Remap existing colors through a local mask. Use a gray ramp to inspect clipping.', words: '' },
  { name: 'Warp', family: 'Revise', alias: 'liquify', guide: 'Move a silhouette without depositing color. Directional push, pinch, expansion and rotation need different vector fields.', words: '' },
  { name: 'Knife blender', family: 'Revise', alias: 'scrape blender', guide: 'Pull two colors into a flat broken plane. A thin leading edge reveals direction changes.', words: '' },
  { name: 'Rake blender', family: 'Revise', alias: 'comb smudge', guide: 'Trail several narrow picks of existing paint. Look for independent tracks across a color boundary.', words: '' },
  { name: 'Finger smudge', family: 'Revise', alias: 'smear', guide: 'Transport an edge along the path for a lost contour. A direction reversal reveals how long color is retained.', words: '' },
  { name: 'Mixer', family: 'Revise', alias: 'colorless blender', guide: 'Unify neighboring colors with little fresh paint. Compare short back-and-forth motion with a single long pull.', words: '' },
  { name: 'Mechanical pencil', family: 'Line', alias: 'technical pencil', guide: 'Keep a narrow core for construction lines and small drafting details. Vary darkness before diameter.', words: '' },
  { name: 'Side pencil', family: 'Line', alias: 'tilted graphite', guide: 'Lay a broad wedge with the side of the lead. Tilt should widen the footprint without an abrupt switch.', words: '' },
  { name: 'Graphite', family: 'Line', alias: 'lead pencil', guide: 'Build values from fine paper skips. Compare HB and soft grades at the same size and pressure.', words: '' },
  { name: 'Ballpoint', family: 'Line', alias: 'biro', guide: 'Use a narrow dark core for crosshatching. Test whether light passes can accumulate into a dense shadow.', words: '' },
  { name: 'Technical pen', family: 'Line', alias: 'fineliner', guide: 'Draw uniform contours at any speed. Check joins at tiny radii and whether dots survive a tap.', words: 'monoline thin line' },
  { name: 'Flexible nib', family: 'Line', alias: 'G-pen', guide: 'Ink a contour with sharp ends and a swelling downstroke. Test the first and last few samples at low force.', words: '' },
  { name: 'Brush pen', family: 'Line', alias: 'pointed lettering', guide: 'Vary width sharply within cursive joins. Separate the start taper from the end taper.', words: '' },
  { name: 'Rough ink', family: 'Line', alias: 'dry nib', guide: 'Expose grain at a clot of ink or a scratchy turn. Preserve a continuous center for readable contours.', words: '' },
  { name: 'Ink wash', family: 'Line', alias: 'sumi-e', guide: 'Use diluted, directional strokes for foliage or shadows. Wet boundaries pool while the interior stays translucent.', words: '' },
  { name: 'Fountain pen', family: 'Line', alias: 'writing nib', guide: 'Give handwriting a slight fixed bias in width. A split or offset edge suggests a double tine.', words: '' },
  { name: 'Broad nib', family: 'Line', alias: 'calligraphy', guide: 'Make thick and thin letters by changing travel direction under a slanted footprint. Compare rotation with a fixed nib.', words: '' },
  { name: 'Rigger', family: 'Line', alias: 'liner', guide: 'Draw long cables and fine stems. Smooth gradual turns without cutting sharp corners.', words: '' },
  { name: 'Broken line', family: 'Line', alias: 'dash and dot', guide: 'Space dashes by path length for borders. Carry phase through bends and across event batches.', words: '' },
  { name: 'Outline', family: 'Line', alias: 'hollow tube', guide: 'Stroke the boundary of a wider path. Inspect inside corners and intersections for unwanted caps.', words: '' },
  { name: 'Ink pen', family: 'Line', alias: 'inking', guide: 'Lay a compact, legible dark line. Use pressure for contour weight or lock width for lettering.', words: 'lineart smooth ink' },
  { name: 'Charcoal pencil', family: 'Dry media', alias: 'compressed stick point', guide: 'Give a dark core a dusty margin. Keep the tip fine enough to turn eyelashes and seams.', words: '' },
  { name: 'Charcoal', family: 'Dry media', alias: 'vine charcoal', guide: 'Block a silhouette with a torn granular edge. Drag the side across a midtone to see large paper gaps.', words: '' },
  { name: 'Chalk', family: 'Dry media', alias: 'school chalk', guide: 'Lay powdery high values on a dark ground. Look for fine pinholes inside the mark.', words: '' },
  { name: 'Oil pastel', family: 'Dry media', alias: 'grease stick', guide: 'Lay dense waxy color with streaked drag. Overlap light and dark to test cover.', words: '' },
  { name: 'Soft pastel', family: 'Dry media', alias: 'pastel stick', guide: 'Mass color on toothy paper. A flat side and a thin edge should give different widths.', words: '' },
  { name: 'Wax crayon', family: 'Dry media', alias: 'wax pencil', guide: 'Build bright, broken color with stubborn grain gaps. Keep the tooth fixed as strokes cross.', words: '' },
  { name: 'Highlighter', family: 'Dry media', alias: 'transparent marker', guide: 'Flag text with a transparent strip. Look for even density within one gesture and buildup after a lift.', words: '' },
  { name: 'Chisel marker', family: 'Dry media', alias: 'broad marker', guide: 'Fill graphic planes with a clipped end. Watch the diagonal edge when the hand reverses.', words: '' },
  { name: 'Felt marker', family: 'Dry media', alias: 'felt tip', guide: 'Use a porous edge for design sketches. Dry variants skip while glazed variants layer at crossings.', words: '' },
  { name: 'Water bloom', family: 'Paint', alias: 'backrun', guide: 'Place a light interior with a branching rim in a wash. A simulated backrun requires water returning into damp paint.', words: '' },
  { name: 'Granulating wash', family: 'Paint', alias: 'sediment', guide: 'Leave pigment in paper valleys while preserving a pale wash. Check that deposits register across passes.', words: '' },
  { name: 'Wet edge', family: 'Paint', alias: 'fringe', guide: 'Darken the boundary of a translucent region. Connect adjoining strokes to see whether internal seams disappear.', words: '' },
  { name: 'Watercolor', family: 'Paint', alias: 'transparent wash', guide: 'Layer transparent color for skies. Distinguish a textured alpha stamp from transport by watching a stationary edge.', words: 'water colour' },
  { name: 'Glaze', family: 'Paint', alias: 'scumble glaze', guide: 'Tint an existing plane while retaining its value structure. Compare many low-flow dabs with separate passes.', words: 'build up' },
  { name: 'Impasto', family: 'Paint', alias: 'relief paint', guide: 'Show ridges on thick highlights. Change the virtual light to distinguish stored height from baked shading.', words: '' },
  { name: 'Palette knife', family: 'Paint', alias: 'painting blade', guide: 'Pull a broad slab of color to a sharp lip. A scraper removes or redistributes existing material.', words: '' },
  { name: 'Fan brush', family: 'Paint', alias: 'fan rake', guide: 'Break foliage and hair into a splayed row of tracks. Tip rotation controls the spread.', words: '' },
  { name: 'Rake', family: 'Paint', alias: 'comb', guide: 'Pull parallel furrows through a wet passage. Adjust bristle count independently of width.', words: '' },
  { name: 'Filbert', family: 'Paint', alias: 'oval bright', guide: 'Model a cheek with a flat center and rounded corners. Turn the oval to make thin edge accents.', words: '' },
  { name: 'Dry brush', family: 'Paint', alias: 'scumble', guide: 'Skim the high points of paper with a broken footprint. Reverse a stroke to see repeated texture.', words: '' },
  { name: 'Roller', family: 'Paint', alias: 'brayer', guide: 'Lay long bands of opaque texture. Preserve direction and avoid a stack of rounded caps.', words: '' },
  { name: 'Sponge', family: 'Paint', alias: 'daub', guide: 'Dab broken masses for stone or foliage. Vary orientation while keeping a recognizable pore scale.', words: '' },
  { name: 'Oil', family: 'Paint', alias: 'loaded oil brush', guide: 'Pull streaks of color between neighboring shapes. Test whether the brush picks up a second hue and runs out of paint.', words: '' },
  { name: 'Acrylic', family: 'Paint', alias: 'synthetic flat', guide: 'Cover a plane with a crisp bristled pass. Compare a dry skip with a loaded gel edge.', words: '' },
  { name: 'Gouache', family: 'Paint', alias: 'opaque watercolor', guide: 'Lay opaque matte shapes across an underdrawing. Test if a lighter pass can cover dark paint.', words: 'hard round' },
  { name: 'Bristles', family: 'Paint', alias: 'hog hair', guide: 'Draw multiple separated tracks. True independent bristles can carry differing loads through a turn.', words: '' },
  { name: 'Wet mixer', family: 'Paint', alias: 'wet-on-wet', guide: 'Model a soft junction by loading and lifting color together. See how far the original paint travels.', words: '' },
  { name: 'Flat brush', family: 'Paint', alias: 'square block', guide: 'Cut hard planes with the broad side or narrow edge of a rectangle. Useful for block-ins and architecture.', words: '' },
  { name: 'Soft round', family: 'Paint', alias: 'feathered round', guide: 'Turn a form with a continuous falloff. Compare a single touch and an extended pass.', words: '' },
  { name: 'Basic round', family: 'Paint', alias: 'solid brush', guide: 'Block a silhouette or cut back a shape. Check for scallops at tight spacing and opaque center coverage.', words: '' },
  { name: 'Airbrush', family: 'Spray and light', alias: 'atomizer', guide: 'Build a soft gradient outside a silhouette. Dwell buildup and a feathered moving stamp are separate controls.', words: 'soft shadow' },
  { name: 'Splatter', family: 'Spray and light', alias: 'splash', guide: 'Fling irregular droplets around a core for paint accidents. Inspect the distribution of large drops and tiny satellites.', words: '' },
  { name: 'Spray', family: 'Spray and light', alias: 'aerosol', guide: 'Scatter many fine marks into a cloud. Adjust radius and count separately to control density.', words: '' },
  { name: 'Stipple', family: 'Spray and light', alias: 'pointillism', guide: 'Shade with discrete points. Change coverage by varying point count rather than blurring each dot.', words: '' },
  { name: 'Neon', family: 'Spray and light', alias: 'light tube', guide: 'Set a luminous thin core inside a wider halo. Test additive buildup on a dark ground.', words: '' },
  { name: 'Glow', family: 'Spray and light', alias: 'light pen', guide: 'Light local accents with a low-opacity halo. Watch the value of the center on white versus black.', words: '' },
  { name: 'Bokeh', family: 'Spray and light', alias: 'defocused lights', guide: 'Scatter translucent lens discs for depth. Keep edges and sizes varied so the background recedes.', words: '' },
  { name: 'Sparkle', family: 'Spray and light', alias: 'starfield', guide: 'Place rare bright crosses with a fine dust layer. A few large stars set the scale.', words: '' },
  { name: 'Spectrum', family: 'Spray and light', alias: 'rainbow', guide: 'Travel through hues along a path. Bind color change to distance to keep stripes stable across different speeds.', words: '' },
  { name: 'Pixel dither', family: 'Surface and print', alias: 'ordered screen', guide: 'Suggest intermediate values with grid-aligned clusters. Keep phase fixed between lifts to prevent seams.', words: '' },
  { name: 'Pixel brush', family: 'Surface and print', alias: 'binary pencil', guide: 'Place solid grid cells for sprites. Disable subpixel filtering and test one-pixel diagonal corners at high zoom.', words: '' },
  { name: 'Halftone', family: 'Surface and print', alias: 'screentone', guide: 'Build printed values from regular dots. Check screen angle and phase at final output size to prevent moiré.', words: 'screentone' },
  { name: 'Hatching', family: 'Surface and print', alias: 'crosshatch', guide: 'Lay parallel or crossing marks to shade a plane. Vary angle independently from hand direction.', words: '' },
  { name: 'Fabric', family: 'Surface and print', alias: 'textile', guide: 'Repeat a weave across folds. A fixed pattern suits flat material while a warped repeat can follow perspective.', words: '' },
  { name: 'Masonry', family: 'Surface and print', alias: 'stone texture', guide: 'Build chipped planar detail and joints. Separate large cracks from small grain to keep scale believable.', words: '' },
  { name: 'Wood', family: 'Surface and print', alias: 'woodgrain', guide: 'Follow a board with streaks and knots. Rotate grain with the plane and avoid repeating the same knot.', words: '' },
  { name: 'Canvas', family: 'Surface and print', alias: 'paper grain', guide: 'Break paint with a persistent substrate. Sweep twice in opposite directions to see whether the weave stays put.', words: '' },
  { name: 'Noise', family: 'Surface and print', alias: 'static', guide: 'Break smooth areas with small independent values or colors. A stable seed keeps history replay predictable.', words: '' },
  { name: 'Pattern fill', family: 'Surface and print', alias: 'tile brush', guide: 'Reveal a repeated image through a stroke mask. Test continuity between adjacent passes and across tile boundaries.', words: '' },
  { name: 'Texture', family: 'Surface and print', alias: 'grunge', guide: 'Stamp irregular surface detail. Watch for a repeating motif and separate texture scale from brush diameter.', words: '' },
  { name: 'Feathers', family: 'Motifs and place', alias: 'plumage', guide: 'Align short barbs along a shaft. Use pressure to taper both the silhouette and the fringe.', words: '' },
  { name: 'Hair', family: 'Motifs and place', alias: 'fur', guide: 'Group strands into locks. Break the silhouette with sparse outliers and preserve a strong flow direction.', words: 'fur' },
  { name: 'Grass', family: 'Motifs and place', alias: 'ground cover', guide: 'Cluster upright tapered blades along a ground plane. Scatter roots laterally and vary height with depth.', words: '' },
  { name: 'Vine', family: 'Motifs and place', alias: 'trailing foliage', guide: 'Place leaves on a continuous stem. Alternate sides and carry the branch phase through corners.', words: '' },
  { name: 'Flower', family: 'Motifs and place', alias: 'blossom', guide: 'Build a floral patch with rotating silhouettes or multi-part petals. Avoid obvious cloning of one flower.', words: '' },
  { name: 'Foliage', family: 'Motifs and place', alias: 'tree canopy', guide: 'Build clustered canopy masses. Keep a large readable silhouette under the small marks.', words: '' },
  { name: 'Landscape', family: 'Motifs and place', alias: 'terrain stamp', guide: 'Place ridges, contours or distant silhouettes. Keep the horizon consistent when the path turns.', words: '' },
  { name: 'Cloud', family: 'Motifs and place', alias: 'cumulus', guide: 'Build overlapping light masses with soft internal edges. Mix broad shadow planes with crisp lit rims.', words: '' },
  { name: 'Smoke', family: 'Motifs and place', alias: 'fog', guide: 'Trail low-opacity wisps with a broken contour. Vary width along the stream and leave gaps.', words: 'haze' },
  { name: 'Flame', family: 'Motifs and place', alias: 'embers', guide: 'Lead a bright accent into a tapering trail. Rising trajectories differ from isolated flame stamps.', words: '' },
  { name: 'Water surface', family: 'Motifs and place', alias: 'foam', guide: 'Lay horizontal broken reflections or a fringe of foam. Track wave scale separately from opacity.', words: 'reflection' },
  { name: 'Weather', family: 'Motifs and place', alias: 'precipitation', guide: 'Lay streaks or flakes at a shared wind angle. Vary depth through length, size and opacity.', words: '' },
  { name: 'Chain', family: 'Motifs and place', alias: 'linked trim', guide: 'Space oriented units along a centerline. Test half-link offsets and corners for disconnections.', words: '' },
  { name: 'Sewing', family: 'Motifs and place', alias: 'stitched trim', guide: 'Repeat thread across a seam. Preserve pitch on bends and alternate short crossing marks.', words: '' },
  { name: 'Ribbon', family: 'Motifs and place', alias: 'path trim', guide: 'Sweep paired edges down a path. A texture bent to the centerline differs from rotating discrete motifs.', words: '' },
  { name: 'Stamp', family: 'Motifs and place', alias: 'decorative imprint', guide: 'Place discrete symbols at taps or intervals. Distinguish random sequence, animated cells and fixed repeats.', words: '' },
  { name: 'Path memory', family: 'Construct and move', alias: 'web drawing', guide: 'Connect nearby samples from the current drawing. Re-enter a previous line to see the web thicken.', words: '' },
  { name: 'Grid brush', family: 'Construct and move', alias: 'lattice', guide: 'Quantize generated marks around nearby cell centers. Move slowly across the boundary to expose switching.', words: '' },
  { name: 'Shape builder', family: 'Construct and move', alias: 'silhouette fill', guide: 'Fill a swept contour as the hand moves. Inspect self-crossings and winding behavior.', words: '' },
  { name: 'Flowing particles', family: 'Construct and move', alias: 'tracer', guide: 'Emit multiple paths with persistent speed or phase. Compare sharp turns with a scatter brush to reveal inertia.', words: '' },
  { name: 'Spring strands', family: 'Construct and move', alias: 'elastic trail', guide: 'Let followers lag behind the pointer and overshoot a corner. Damping controls how quickly they settle.', words: '' },
  { name: 'Gravity and drips', family: 'Construct and move', alias: 'running ink', guide: 'Let marks fall away from a gesture. Check time-step dependence and whether the trail follows canvas gravity.', words: '' },
  { name: 'Colored pencil', family: 'Line', alias: 'polychrome pencil', guide: 'Build transparent strands of color by following form. Compare light layers on a fixed tooth against high-pressure burnishing.', words: '' },
  { name: 'Conté', family: 'Dry media', alias: 'compressed drawing crayon', guide: 'Give figure shadows a broad, squared stroke. Use the corner for dark contours and group the value masses with the side.', words: '' },
];

// Brush ids by type. A new built-in brush needs a line here.
const IDS_BY_TYPE = {
  'Texture lift': ['lift'],
  'Blur': ['blur', 'blur-strong'],
  'Dodge': ['photo-dodge', 'photo-shadows'],
  'Burn': ['photo-burn', 'photo-highlights'],
  'Color replace': ['replace'],
  'Tone adjustment': ['darken'],
  'Warp': ['warp-push', 'warp-pinch', 'warp-bulge', 'warp-twirl'],
  'Rake blender': ['blend-bristle', 'blend-soft', 'blend-thick'],
  'Finger smudge': ['smudge', 'finger-paint'],
  'Mechanical pencil': ['mechanical-pencil'],
  'Side pencil': ['shading-pencil'],
  'Graphite': ['sketch-pencil', 'soft-sketch'],
  'Technical pen': ['fineliner'],
  'Brush pen': ['brush-pen'],
  'Rough ink': ['ink-drag'],
  'Ink wash': ['wash-pale', 'wash-bleeding', 'wash-split'],
  'Broad nib': ['calligraphy'],
  'Broken line': ['dashed', 'dotted'],
  'Ink pen': ['ink-pen'],
  'Charcoal': ['charcoal'],
  'Chalk': ['chalk'],
  'Oil pastel': ['pastel-oil'],
  'Soft pastel': ['pastel', 'pastel-soft', 'pastel-hard'],
  'Wax crayon': ['wax-crayon'],
  'Chisel marker': ['marker'],
  'Felt marker': ['felt-tip'],
  'Water bloom': ['water-bloom'],
  'Granulating wash': ['water-granular'],
  'Wet edge': ['mark-bleed', 'mark-wet'],
  'Watercolor': ['watercolor-wash', 'blotchy-wash', 'water-round', 'water-fine'],
  'Glaze': ['glaze'],
  'Impasto': ['thick-bristle', 'thick-flat', 'thick-ridges', 'thick-dry'],
  'Palette knife': ['mark-knife', 'knife-spread', 'knife-edge', 'knife-scrape'],
  'Fan brush': ['fan-brush'],
  'Filbert': ['oil-filbert'],
  'Dry brush': ['dry-brush', 'dry-pigment'],
  'Sponge': ['sponge', 'sponge-sea', 'sponge-fine', 'sponge-kitchen'],
  'Oil': ['oil-paint', 'oil-round'],
  'Acrylic': ['acrylic-flat', 'acrylic-dry', 'acrylic-body'],
  'Gouache': ['gouache', 'gouache-flat', 'gouache-round', 'gouache-streaked'],
  'Bristles': ['streaky-brush', 'oil-coarse'],
  'Wet mixer': ['oil-glazed'],
  'Flat brush': ['flat-brush'],
  'Soft round': ['soft-round'],
  'Airbrush': ['airbrush', 'airbrush-fine', 'airbrush-wide', 'airbrush-hard', 'mist'],
  'Splatter': ['splatter'],
  'Spray': ['spray-paint', 'sand'],
  'Stipple': ['speckle', 'stipple'],
  'Neon': ['neon', 'mark-tube'],
  'Glow': ['glow-pen', 'mark-aurora'],
  'Bokeh': ['mark-bokeh'],
  'Sparkle': ['galaxy', 'sparkles', 'mark-fairy'],
  'Spectrum': ['rainbow', 'rainbow-ribbon'],
  'Pixel dither': ['surface-ordered', 'surface-cluster', 'surface-bands', 'surface-checker'],
  'Pixel brush': ['pixel', 'pixel-spray', 'pixel-rainbow', 'pixel-dashes', 'surface-bevel', 'surface-broken'],
  'Halftone': ['halftone', 'comic-dots', 'surface-news'],
  'Hatching': ['hatching', 'surface-hatch', 'surface-etch', 'surface-carve', 'mark-speed-lines'],
  'Fabric': ['linen', 'surface-denim', 'surface-herring', 'surface-basket', 'surface-knit', 'surface-lace', 'surface-quilt'],
  'Masonry': ['stone', 'concrete', 'surface-brick', 'surface-plaster'],
  'Wood': ['wood-grain', 'surface-wood'],
  'Canvas': ['canvas-paint', 'rough-paper'],
  'Noise': ['tv-static', 'color-static'],
  'Pattern fill': ['surface-koi'],
  'Texture': ['cracked-paint', 'surface-cork', 'surface-pits'],
  'Feathers': ['sprig-feathers'],
  'Hair': ['fur', 'mark-braid'],
  'Grass': ['grass'],
  'Vine': ['mark-vine', 'mark-ivy', 'sprig-ivy', 'sprig-wisteria', 'sprig-rose', 'sprig-pine'],
  'Flower': ['flowers', 'mark-wildflower', 'sprig-cherry'],
  'Foliage': ['leaves', 'mark-fern', 'mark-moss', 'mark-pine', 'pine-needles', 'sprig-autumn', 'sprig-fern', 'sprig-eucalyptus', 'sprig-seaweed', 'sprig-mushrooms'],
  'Landscape': ['mark-ridge', 'mark-road', 'mark-trees', 'surface-contour'],
  'Cloud': ['cumulus', 'soft-cloud', 'cloud-bank', 'wispy-cloud', 'cirrus', 'storm-cloud', 'cotton', 'cloud-puffs', 'sunset-cloud', 'clouds'],
  'Smoke': ['smoke', 'fog'],
  'Flame': ['fire', 'embers'],
  'Water surface': ['sea-foam', 'mark-coast', 'mark-water'],
  'Weather': ['snowflakes', 'raindrops', 'lightning', 'wind-rain', 'mark-fork'],
  'Chain': ['bead-chain', 'mark-rail', 'mark-zip', 'sprig-wire', 'sprig-chain'],
  'Sewing': ['cross-stitch', 'mark-stitch'],
  'Ribbon': ['candy-stripe', 'mark-cord', 'mark-lights', 'mark-film', 'pottery'],
  'Stamp': ['stars', 'hearts', 'moons', 'paw-prints', 'bubbles', 'diamonds', 'triangles', 'confetti', 'sprig-coral', 'sprig-butterflies', 'sprig-birds', 'sprig-fish', 'sprig-gems'],
  'Flowing particles': ['particle-silk', 'particle-plume'],
  'Spring strands': ['particle-spring', 'particle-orbit'],
  'Gravity and drips': ['particle-fountain', 'particle-drips'],
};

const TYPE_BY_NAME = new Map(BRUSH_TYPES.map(type => [type.name, type]));
// id to { type, set }. The set is the Legacy set for the built-in brushes above and null for a brush from a set file.
const KIND_BY_ID = new Map();
for (const [name, ids] of Object.entries(IDS_BY_TYPE)) for (const id of ids) KIND_BY_ID.set(id, { type: TYPE_BY_NAME.get(name), set: LEGACY_SET });
for (const rows of Object.values(BRUSH_SETS)) for (const [name, id] of rows) KIND_BY_ID.set(id, { type: TYPE_BY_NAME.get(name), set: null });

/**
 * What is wrong with the rows of one family's set file, as a list of messages.
 * A row is [type, id, label, settings] and its type must be a type of that family.
 */
export function rowProblems(family, rows) {
  const problems = [];
  rows.forEach((row, index) => {
    const [type, id, label, settings] = Array.isArray(row) ? row : [];
    const at = `${family} row ${index + 1}${typeof id === 'string' && id ? ` (${id})` : ''}`;
    if (!TYPE_BY_NAME.has(type)) problems.push(`${at}: ${JSON.stringify(type)} is not a brush type`);
    else if (TYPE_BY_NAME.get(type).family !== family) problems.push(`${at}: ${type} belongs to ${TYPE_BY_NAME.get(type).family}, not ${family}`);
    if (typeof id !== 'string' || !id) problems.push(`${at}: the id is missing`);
    if (typeof label !== 'string' || !label) problems.push(`${at}: the label is missing`);
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) problems.push(`${at}: the settings are missing`);
  });
  return problems;
}

/** Family, type and set of a built-in SJ brush, or null for a custom brush or an unknown id. The set is null for a brush from a set file. */
export function brushKind(brush) {
  const kind = KIND_BY_ID.get(brush?.id);
  return kind?.type ? { family: kind.type.family, type: kind.type.name, set: kind.set } : null;
}

/** The type record for a type name, or undefined. */
export function brushType(name) {
  return TYPE_BY_NAME.get(name);
}
