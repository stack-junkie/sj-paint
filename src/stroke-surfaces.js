// What a stroke keeps beside the picture: the old pixels where it painted and its own paint, both in tiles, so the cost and
// the memory of a stroke follow the area it paints and not the size of the picture. Boxes are whole { left, top, right, bottom }.
import { haveMemory, memoryError } from './canvas-memory.js';
import { overlap, unionBox } from './math.js';

/** A picture with more pixels than this is too much to send to the graphics card whole. */
export const LARGE_PIXELS = 32 * 1024 * 1024;
// Direct3D 11 takes no texture with a longer side, so Chromium keeps such a canvas in main memory.
const LARGEST_TEXTURE = 16384;
/** Whether a picture is too large for the graphics card. */
export const isLarge = ({ width, height }) => width * height > LARGE_PIXELS || Math.max(width, height) > LARGEST_TEXTURE;
// Keep the backing store and the visible portion on the same side of the GPU boundary.
// Uploading a 5000 by 4000 layer to start a stroke takes longer than the first mark budget.
export const useWindowedSurface = picture => isLarge(picture) || picture.width * picture.height >= 12_000_000;
/**
 * Context options for surfaces that a stroke on this picture draws on it. Canvases that are drawn on each other have to be
 * of one kind: what crosses between main memory and the graphics card crosses whole. Drawing a surface of the graphics card
 * on a layer moves the layer there too, so on a large picture every surface stays in main memory.
 */
export const surfaceOptions = picture => useWindowedSurface(picture) ? { willReadFrequently: true } : undefined;

/**
 * A surface the size of `canvas`, as { canvas, context, checked }. One in main memory has its memory when this returns. For one
 * on the graphics card that takes milliseconds to find out, so that is left to checkSurfaces().
 */
export function makeSurface(canvas, contextOptions) {
  const surface = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(canvas.width, canvas.height)
    : (canvas.ownerDocument ?? globalThis.document).createElement('canvas');
  surface.width = canvas.width;
  surface.height = canvas.height;
  const context = surface.getContext('2d', contextOptions);
  if (!context) throw new Error('A 2D canvas context is required to paint.');
  const made = { canvas: surface, context, checked: false };
  if (contextOptions?.willReadFrequently) refuse([made], { blank: true });
  return made;
}
/**
 * Throws when one of these surfaces has no memory, so that what was drawn on it is not there. Each is checked once, because a
 * surface keeps the memory it has. They share the wait for the graphics card, so it is best to check many at once. `blank` is
 * for surfaces with a transparent last pixel and takes half as long.
 */
export function checkSurfaces(surfaces, options) {
  const fresh = surfaces.filter(surface => !surface.checked);
  if (fresh.length && !haveMemory(fresh.map(({ canvas }) => canvas), options)) throw memoryError();
  for (const surface of fresh) surface.checked = true;
}
/** The same, and free them all when one is refused. */
function refuse(surfaces, options) { try { checkSurfaces(surfaces, options); } catch (error) { surfaces.forEach(freeSurface); throw error; } }
/** Whether the surfaces a stroke has outgrown take so much memory that they have to be checked and freed before it ends. */
export const tooMany = surfaces => surfaces.reduce((sum, { canvas }) => sum + canvas.width * canvas.height, 0) > 16e6;
/** How far from its dabs a stroke of this size draws. Marks can stick out a little, and Chromium smooths a line close to the edge of a clip in another way. */
export const reachPast = (size, { a, b, c, d }) => 8 + Math.ceil(size * Math.sqrt(Math.abs(a * d - b * c)) * .25);
// Canvases that moveToCard() has moved. They stay there.
const onCard = new WeakSet();
/** Whether a picture has been moved to the graphics card, so reading its bytes takes a round trip however few they are. */
export const isOnCard = canvas => onCard.has(canvas);
/** Move a picture to the graphics card. It goes there with the first paint in any case, and only then is it fast to copy from it. */
function moveToCard(canvas) {
  if (onCard.has(canvas)) return;
  const blank = makeSurface({ width: 1, height: 1, ownerDocument: canvas.ownerDocument }), context = canvas.getContext('2d');
  blank.context.clearRect(0, 0, 1, 1);
  context.save(); resetState(context); context.drawImage(blank.canvas, 0, 0); context.restore();
  onCard.add(canvas);
}
/** Free the pixels of a surface at once. */
export const freeSurface = surface => { if (surface) surface.canvas.width = surface.canvas.height = 0; };

/** Set everything that changes how a context draws to its first value. */
export function resetState(context) {
  context.resetTransform();
  Object.assign(context, { globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none', shadowColor: 'transparent', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, imageSmoothingEnabled: true, imageSmoothingQuality: 'low' });
  context.setLineDash([]);
}

// Chromium only copies a canvas when the copy is used. Until then the next write to that canvas first copies all of it.
let sink;
/**
 * Use a surface that a picture was just drawn on, so that writing to the picture costs nothing extra. A read does that at once,
 * but on the graphics card it takes milliseconds. `options` are those of the surface.
 */
export function settle({ canvas, context }, options) {
  if (options) { context.getImageData(0, 0, 1, 1); return; }
  sink ??= makeSurface({ width: 1, height: 1 });
  sink.context.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
}

// A multiple of the tile of media-surface.js, so that a chunk of a texture map lies in one tile.
const SIDE = 512;
// Chromium mixes a canvas that is drawn whole with other rounding than a part of one. With a spare pixel it is always a part.
export const SPARE = 1;
// How many tiles are made at a time on the graphics card, and how many a stroke has ready once it needs more than the first
// ones. A check takes milliseconds there, for one as for many, so the tiles for later are made between the frames. A short
// stroke makes few tiles, whatever the size of the picture.
const BATCH = 4, AHEAD = 8;
/**
 * A surface the size of `picture` that only exists where something is on it. With `fill(tile)` every tile starts with the
 * pixels that puts on its `context`, which has the origin at the tile's `x` and `y` in the picture. `check` says that the
 * picture is about to lose those pixels, so a tile gets them only once it is sure to have its memory, and is refused without.
 */
export function createTiles(picture, { fill = null, check = false, options = surfaceOptions(picture) } = {}) {
  const { width, height, ownerDocument } = picture, columns = Math.ceil(width / SIDE), tiles = new Map(), ahead = [];
  let waiting = 0;
  const blank = count => Array.from({ length: count }, () => makeSurface({ width: SIDE + SPARE, height: SIDE + SPARE, ownerDocument }, options));
  /** Have `count` tiles ready that are checked, and some for the next time if there is memory for them. */
  function prepare(count) {
    const missing = count - ahead.length, most = columns * Math.ceil(height / SIDE) - tiles.size - ahead.length;
    if (missing <= 0) return;
    for (const more of new Set([Math.min(most, Math.max(missing, BATCH)), missing])) {
      const made = blank(more);
      try { refuse(made, { blank: true }); ahead.push(...made); return; } catch (error) { if (more === missing) throw error; }
    }
  }
  /** Make more tiles for later, a few at a time. Where there is no memory for them, the stroke makes those it needs itself, and fails if it cannot. */
  function prepareLater() {
    if (waiting || ahead.length >= AHEAD || tiles.size + ahead.length <= BATCH) return;
    waiting = setTimeout(() => {
      waiting = 0;
      const had = ahead.length;
      try { prepare(Math.min(AHEAD, had + BATCH)); } catch { return; }
      if (ahead.length > had) prepareLater();
    });
  }
  /** Add the tiles that are missing at these places, all of them or none. */
  function add(places) {
    const made = [], early = check && !options;
    if (early) prepare(places.length);
    try {
      for (const [key, x, y] of places) {
        const tile = { x, y, across: Math.min(SIDE, width - x), down: Math.min(SIDE, height - y), ...early ? ahead.pop() : blank(1)[0] };
        made.push([key, tile]); fill?.(tile);
      }
    } catch (error) { for (const [, tile] of made) freeSurface(tile); throw error; }
    for (const [key, tile] of made) tiles.set(key, tile);
    if (early) prepareLater();
  }
  /** Call `visit(tile, x, y, width, height)` for the part of a box in each tile, in pixels of the picture. `make` adds the tiles that are missing. */
  function each(box, make, visit) {
    const left = Math.max(0, box.left), top = Math.max(0, box.top), right = Math.min(width, box.right), bottom = Math.min(height, box.bottom);
    if (left >= right) return;
    const places = [];
    for (let y = top - top % SIDE; y < bottom; y += SIDE) for (let x = left - left % SIDE; x < right; x += SIDE) places.push([y / SIDE * columns + x / SIDE, x, y]);
    if (make) { const missing = places.filter(([key]) => !tiles.has(key)); if (missing.length) add(missing); }
    for (const [key, x, y] of places) {
      const tile = tiles.get(key);
      if (!tile) continue;
      const from = Math.max(left, x), down = Math.max(top, y);
      visit(tile, from, down, Math.min(right, x + SIDE) - from, Math.min(bottom, y + SIDE) - down);
    }
  }
  return {
    each,
    /** Take over a box of a canvas that shows the picture from (left, top). */
    take(canvas, box, left = 0, top = 0) {
      each(box, true, (tile, x, y, across, down) => {
        const { context } = tile;
        context.clearRect(x - tile.x, y - tile.y, across, down);
        context.drawImage(canvas, x - left, y - top, across, down, x - tile.x, y - tile.y, across, down); settle(tile, options);
      });
    },
    /** Draw a box on a context, moved by `dx` and `dy`. */
    put(context, box, dx = 0, dy = 0) {
      each(box, Boolean(fill), (tile, x, y, across, down) => context.drawImage(tile.canvas, x - tile.x, y - tile.y, across, down, x + dx, y + dy, across, down));
    },
    all: () => tiles.values(),
    surfaces: () => [...tiles.values()],
    release() { clearTimeout(waiting); for (const tile of [...tiles.values(), ...ahead.splice(0)]) freeSurface(tile); tiles.clear(); },
  };
}

/**
 * The pixels a canvas had before an edit, saved just before each is first written to. Whoever writes to the canvas calls
 * keep() first with a box around what it is about to change. Everywhere else the canvas still has its old pixels itself.
 * `still` is for strokes that work on the bytes of a picture. They leave it in main memory if it is there, because a faint
 * color can read back one step off from the graphics card. Pixels that do not fit in memory are refused before the canvas can
 * lose them, except on one that is only shown (`display`).
 */
export function createKeptPixels(canvas, { still = false, display = false } = {}) {
  const { width, height } = canvas, options = still && !onCard.has(canvas) ? { willReadFrequently: true } : surfaceOptions(canvas), live = canvas.getContext('2d');
  const tiles = createTiles(canvas, { options, check: !display, fill: tile => {
    const { context, x, y, across, down } = tile;
    if (!options) moveToCard(canvas);
    context.drawImage(canvas, x, y, across, down, 0, 0, across, down);
    settle(tile, options);
  } });
  // What was read last, as blocks of the same columns. Those pixels are old, so they stay right, and the end of an edit reads them twice.
  let last = [];
  /** Put the old pixels on a context that shows the canvas as it is now, with its origin at (left, top) of the canvas. */
  function cover(context, left = 0, top = 0) {
    for (const { canvas: kept, x, y, across, down } of tiles.all()) {
      context.clearRect(x - left, y - top, across, down); context.drawImage(kept, 0, 0, across, down, x - left, y - top, across, down);
    }
  }
  /** A new surface with the old pixels of a box, which may reach past the edges of the canvas. Whoever needs more than a look at it checks it. */
  function picture({ left, top, right, bottom }) {
    const surface = makeSurface({ width: right - left, height: bottom - top, ownerDocument: canvas.ownerDocument }, options);
    surface.context.drawImage(canvas, -left, -top); cover(surface.context, left, top);
    return surface;
  }
  function readOld(x, y, across, down) {
    for (const tile of tiles.all()) if (x >= tile.x && y >= tile.y && x + across <= tile.x + tile.across && y + down <= tile.y + tile.down) return tile.context.getImageData(x - tile.x, y - tile.y, across, down);
    if (![...tiles.all()].some(tile => overlap({ left: x, top: y, right: x + across, bottom: y + down }, { left: tile.x, top: tile.y, right: tile.x + tile.across, bottom: tile.y + tile.down }))) return live.getImageData(x, y, across, down);
    const surface = picture({ left: x, top: y, right: x + across, bottom: y + down });
    try { checkSurfaces([surface]); return surface.context.getImageData(0, 0, across, down); } finally { freeSurface(surface); }
  }
  return {
    canvas, width, height, cover, picture, put: tiles.put, disjoint: true,
    /** Save a box of the canvas before something writes to it. */
    keep(box) { tiles.each(box, true, (tile, x, y, across, down) => { tile.written = unionBox(tile.written, { left: x, top: y, right: x + across, bottom: y + down }); }); },
    /** The areas that were announced to keep(), as { x, y, width, height } with no pixel in common. */
    get areas() { return [...tiles.all()].flatMap(({ written }) => written ? { x: written.left, y: written.top, width: written.right - written.left, height: written.bottom - written.top } : []); },
    get bytes() { let bytes = 0; for (const tile of tiles.all()) bytes += tile.canvas.width * tile.canvas.height * 4; return bytes; },
    /** The old pixels of an area as ImageData. */
    read(x, y, across, down) {
      const held = last.filter(block => x >= block.x && x + across <= block.x + block.data.width && y < block.y + block.data.height && block.y < y + down).sort((a, b) => a.y - b.y);
      if (!held.length) {
        const block = { x, y, data: readOld(x, y, across, down) };
        last = last[0]?.x === x && last[0].data.width === across ? [...last, block] : [block];
        return block.data;
      }
      const part = new ImageData(across, down), put = ({ x: left, y: top, data }, from, to) => {
        if (left === x && data.width === across) { part.data.set(data.data.subarray((from - top) * across * 4, (to - top) * across * 4), (from - y) * across * 4); return; }
        for (let row = from; row < to; row++) { const at = ((row - top) * data.width + x - left) * 4; part.data.set(data.data.subarray(at, at + across * 4), (row - y) * across * 4); }
      };
      let row = y;
      for (const block of held) {
        const from = Math.max(row, block.y), to = Math.min(y + down, block.y + block.data.height);
        if (from > row) put({ x, y: row, data: readOld(x, row, across, from - row) }, row, from);
        if (to > from) { put(block, from, to); row = to; }
      }
      if (row < y + down) put({ x, y: row, data: readOld(x, row, across, y + down - row) }, row, y + down);
      return part;
    },
    /** Put the old pixels back on the canvas. */
    restore() { live.save(); try { resetState(live); cover(live); } finally { live.restore(); } },
    release() { tiles.release(); last = []; },
  };
}

/**
 * Paint that a stroke collects apart from the picture. Chromium smooths an edge by its exact place on a surface, so paint
 * drawn on a smaller one comes out slightly different. The paint is therefore drawn on `ctx`, a surface the size of the
 * picture, and taken off again right away. `kept` has the old pixels of that surface when it is the picture itself.
 * With `apart` it is drawn on a surface of its own that only reaches around the box. That is for paint put down at whole pixels,
 * which comes out the same anywhere. The paint is checked by whoever ends the stroke, with `surfaces()`, unless the canvas is
 * only shown (`display`).
 */
export function createSheet(ctx, { kept = null, options = surfaceOptions(ctx.canvas), apart = false, display = false } = {}) {
  const { canvas } = ctx, tiles = createTiles(canvas, { options });
  // What the surface showed where paint is drawn on it, or with `apart` the surface itself.
  let under;
  // Smaller ones that had paint on them and are not checked yet.
  const outgrown = [];
  return {
    /**
     * Add to the paint around a box with `draw(context, x, y)`, and up to `reach` pixels past it. The context shows the picture
     * from (x, y). `done(context, x, y)` can then read the paint off the surface, and draw on it for that. Afterwards the
     * picture looks as it did.
     */
    paint(box, draw, { reach, done }) {
      const left = Math.max(0, box.left - reach), top = Math.max(0, box.top - reach), right = Math.min(canvas.width, box.right + reach), bottom = Math.min(canvas.height, box.bottom + reach);
      const around = { left, top, right, bottom }, width = right - left, height = bottom - top;
      if (!(under?.canvas.width >= width && under.canvas.height >= height)) {
        // A box that grew once often goes on growing, so the next surface has room for that.
        const roomy = (length, had) => had >= length ? had : had ? Math.ceil(length / 512) * 512 : length;
        const size = { width: roomy(width, under?.canvas.width ?? 0), height: roomy(height, under?.canvas.height ?? 0), ownerDocument: canvas.ownerDocument };
        const larger = makeSurface(size, options);
        // The picture is cleared for a moment while this has its pixels. Once there is memory for them, it stays.
        if (!apart && !display) refuse([larger], { blank: true });
        if (under && !under.checked && !display) outgrown.push(under); else freeSurface(under);
        under = larger;
        if (tooMany(outgrown)) { const old = outgrown.splice(0); refuse(old); old.forEach(freeSurface); }
      }
      const surface = apart ? under.context : ctx, x = apart ? left : 0, y = apart ? top : 0;
      const paintOn = () => {
        resetState(surface); surface.beginPath(); surface.rect(left - x, top - y, width, height); surface.clip();
        surface.clearRect(left - x, top - y, width, height); tiles.put(surface, around, -x, -y);
        surface.save(); try { draw(surface, x, y); } finally { surface.restore(); }
        tiles.take(surface.canvas, around, x, y); done?.(surface, x, y);
      };
      if (apart) { surface.save(); try { paintOn(); } finally { surface.restore(); } return; }
      kept?.keep(around);
      under.context.clearRect(0, 0, width, height); under.context.drawImage(canvas, left, top, width, height, 0, 0, width, height); settle(under, options);
      ctx.save();
      try {
        paintOn();
        resetState(ctx); ctx.clearRect(left, top, width, height); ctx.drawImage(under.canvas, 0, 0, width, height, left, top, width, height);
      } finally { ctx.restore(); }
    },
    put: tiles.put,
    surfaces: () => [...tiles.all(), ...outgrown, ...under ? [under] : []],
  };
}
