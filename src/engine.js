import PROJECT from './project-format.json' with { type: 'json' };
import { assertCanvasMemory } from './canvas-memory.js';
import { normalizeResolution } from './image-metadata.js';
import { createKeptPixels, freeSurface, isLarge, resetState } from './stroke-surfaces.js';
import { BAND, Region, rectangleMask, canvasPixels, divide, drawRegion, findRegion, finish, isSimple, paintRegion, polygonRegion, regionOf, wouldChange } from './pixel-region.js';
import { adjustmentSettings, adjust, readPaths, drawPaths, remapLines, readLayerKind } from './editable-layers.js';
import { readGuides } from './perspective.js';
import { contains, differingRect, differingSteps, readSurface, union } from './surface-diff.js';
import { redrawSurface } from './redraw.js';
import { matrix, translation, multiply, inverse, mapPoint, around, rotation, selectionGeometry, hitSelectionGeometry, gestureTransform, paintSelection, ownsDocumentPoint } from './selection-transform.js';

// Pixel memory follows the memory of the computer: a quarter of it for the layers and the floating selection together,
// from 1 to 8 GiB, and an eighth of that for undo history. Chromium reports at most 32 GB. Without a report, assume 8.
const MEMORY_GIB = Math.min(32, Math.max(4, globalThis.navigator?.deviceMemory ?? 8));
// The side and area are the largest canvas that draws, reads back, encodes and decodes correctly in Electron 44.
// The file limits are in project-format.json, where the desktop process reads them too. A project file is JSON text, and V8
// holds at most 2^29 - 24 characters in one string.
export const PAINT_LIMITS = Object.freeze({
  maxDimension: 65535, maxPixels: 256 * 1024 * 1024, maxLayers: PROJECT.limits.maxLayers,
  maxDocumentBytes: MEMORY_GIB / 4 * 1024 ** 3, historyBytes: MEMORY_GIB / 32 * 1024 ** 3,
  maxEncodedProjectBytes: PROJECT.limits.maxProjectBytes, maxFileBytes: PROJECT.limits.maxFileBytes,
});
// A byte count for messages that name a limit: 1 GiB, 500 MiB.
export const describeBytes = bytes => bytes >= 1024 ** 3 ? `${+(bytes / 1024 ** 3).toFixed(2)} GiB` : `${+(bytes / 1024 ** 2).toFixed(2)} MiB`;
export const DEFAULT_DOCUMENT_SIZE = Object.freeze({ width: 1152, height: 648 });
// Native Paint 11.2605.81.0 ICommandHost.GetDefaultDimensions uses MULSS
// with float32 0.6, then truncates. Properties owns when to request this size.
export function defaultDimensionsForDisplay(metrics) {
  if (!metrics || !['width', 'height'].every(axis => Number.isSafeInteger(metrics[axis]) && metrics[axis] > 0 && metrics[axis] <= 0x7fffffff)) {
    throw new RangeError('Invalid primary display dimensions.');
  }
  const scaled = axis => Math.trunc(Math.fround(Math.fround(metrics[axis]) * Math.fround(0.6)));
  const [width, height] = dimensions(scaled('width'), scaled('height'));
  return { width, height };
}
const { historyBytes: HISTORY_LIMIT, maxPixels: MAX_PIXELS, maxDimension: MAX_DIMENSION, maxLayers: MAX_LAYERS } = PAINT_LIMITS;

function dimensions(width, height) {
  const w = Math.round(Number(width));
  const h = Math.round(Number(height));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1 ||
      w > MAX_DIMENSION || h > MAX_DIMENSION || w * h > MAX_PIXELS) {
    throw new RangeError(`Canvas must be 1 to ${MAX_DIMENSION} pixels per side and at most ${Math.floor(MAX_PIXELS / 1e6)} megapixels.`);
  }
  return [w, h];
}

export function assertDocumentBudget(width, height, layerCount, selectionPixels = 0) {
  const [w, h] = dimensions(width, height);
  if (!Number.isInteger(layerCount) || layerCount < 1 || layerCount > MAX_LAYERS ||
      !Number.isSafeInteger(selectionPixels) || selectionPixels < 0 ||
      w * h * layerCount * 4 + selectionPixels * 5 > PAINT_LIMITS.maxDocumentBytes) {
    throw new RangeError(`The combined layers and floating selection exceed the ${describeBytes(PAINT_LIMITS.maxDocumentBytes)} document pixel limit.`);
  }
  return [w, h];
}

/**
 * A canvas for something that is only shown on screen, and drawn again in every frame of a drag. The browser keeps it where
 * drawing is fastest, on the graphics card when there is one. Never draw one onto a surface from `createCanvas`: that moves
 * the target there as well.
 */
const createFrameCanvas = (width, height) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  frameCanvases.add(canvas);
  return canvas;
};
const frameCanvases = new WeakSet();
/** A canvas for something that is only shown on screen. It stays blank when there is no memory for it. */
export function createDisplayCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Establish one raster backend before any consumer obtains the context.
  // Draft scratch surfaces and accepted layers must use the same antialiasing.
  canvas.getContext('2d', { willReadFrequently: true });
  return canvas;
}
/** A canvas for pixels that count: those of the document, a file or the clipboard. It has its memory when this returns. Throws when there is none. */
export const createCanvas = (width, height) => assertCanvasMemory(createDisplayCanvas(width, height));

// Chromium (seen in 159) skips pixels when it draws a canvas with a side from 16384 to 32767 at less than full size, so thin
// lines turn jagged. The less common blend modes mix neighbouring pixels. On an empty surface this one gives the plain picture.
const SMOOTH_REDUCTION = 'darken', skipsPixels = canvas => Math.max(canvas.width, canvas.height) > 16383;
const drawReduced = (ctx, canvas, width, height) => {
  ctx.globalCompositeOperation = SMOOTH_REDUCTION; ctx.drawImage(canvas, 0, 0, width, height); ctx.globalCompositeOperation = 'source-over';
};
const context = canvas => canvas.getContext('2d', { willReadFrequently: true });
/** Chromium draws a canvas on another one only when that is used. Until then, the next write to the first one copies all of it. */
export const drawNow = canvas => context(canvas).getImageData(0, 0, 1, 1);
const id = () => globalThis.crypto?.randomUUID?.() ?? `layer-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const copy = canvas => {
  const result = createDisplayCanvas(canvas.width, canvas.height);
  context(result).drawImage(canvas, 0, 0);
  return assertCanvasMemory(result);
};
/** Take a picture that code outside the engine drew. A canvas among them may have had no memory, and then it is blank. */
const assertPicture = image => { if (typeof image.getContext === 'function') assertCanvasMemory(image); };
const copyPicture = canvas => { const result = copy(canvas); assertPicture(canvas); return result; };
// Chromium draws 'destination-in' through a hidden surface of the same size, and skips the draw without an error when there
// is no memory for that. Make sure there is, with everything else on the canvas done, and then have it drawn at once.
function keepInside(canvas, draw) {
  assertCanvasMemory(canvas);
  const room = createCanvas(canvas.width, canvas.height);
  room.width = room.height = 0;
  draw(); assertCanvasMemory(canvas);
}
export function maskedCanvas(source, mask, matte) {
  if (!(mask instanceof Uint8Array) || mask.length !== source.width * source.height) {
    throw new Error('The background mask does not match this layer.');
  }
  const image = context(source).getImageData(0, 0, source.width, source.height);
  const unmix = matte?.unmixEdges === true;
  if (matte?.unmixEdges !== undefined && !unmix || unmix &&
      (matte.method !== 'flat-drawing-border-flood' || !Array.isArray(matte.paperRgb) || matte.paperRgb.length !== 3 ||
       !matte.paperRgb.every(value => Number.isInteger(value) && value >= 0 && value <= 255) ||
       image.data.some((value, index) => index % 4 === 3 && value !== 255))) {
    throw new Error('The background matte correction does not match this layer.');
  }
  for (let i = 0; i < mask.length; i++) {
    const offset = i * 4, alpha = mask[i] / 255;
    if (unmix && mask[i] > 0 && mask[i] < 255) {
      // The worker estimates coverage; composition removes the known opaque
      // paper contribution from only those antialiased boundary pixels.
      for (let channel = 0; channel < 3; channel++) image.data[offset + channel] =
        Math.round((image.data[offset + channel] - (1 - alpha) * matte.paperRgb[channel]) / alpha);
    }
    image.data[offset + 3] = Math.round(image.data[offset + 3] * alpha);
  }
  const result = createCanvas(source.width, source.height);
  context(result).putImageData(image, 0, 0);
  return result;
}
// `outlined` selections come from the magic wand. The editor draws the edge of their mask, not only their frame.
function makeSelection({ canvas, mask, layerId, transform = translation(0, 0), outlined = false }) {
  const selected = { canvas, mask, layerId, transform: matrix(transform), outlined: Boolean(outlined) };
  // Compatibility views for existing integrations. Geometry has one canonical owner.
  for (const key of ['x', 'y', 'width', 'height']) {
    Object.defineProperty(selected, key, { enumerable: true, get() { return selectionGeometry(this).bounds[key]; } });
  }
  return selected;
}
// Apply one geometric change to a layer's pixels and to its mask.
const remapLayer = (layer, remap) => ({ ...layer, canvas: remap(layer.canvas), mask: layer.mask ? remap(layer.mask) : null });
/** Erase what a mask hides inside `area`. */
function eraseUnder(ctx, mask, { x, y, width, height }) {
  ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(mask, x, y, width, height, x, y, width, height); ctx.globalCompositeOperation = 'source-over';
}
// A layer's pixels with its mask applied. The mask's opaque parts are hidden.
const shownCanvas = layer => {
  if (!layer.mask) return layer.canvas;
  const shown = copy(layer.canvas), ctx = context(shown);
  ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(layer.mask, 0, 0); ctx.globalCompositeOperation = 'source-over';
  return shown;
};
// Surfaces are the canvases of a document: the pixels and the mask of each layer, and the pixels of a floating selection.
// Snapshots refer to surfaces, they do not copy them. A surface that a snapshot refers to never changes, so one surface
// found in two states has the same pixels in both. `_writable` and `_handOver` keep it that way.
// While a stroke is painted, the snapshot of its edit has the kept pixels of stroke-surfaces.js in place of the painted surface.
// An engine edit that changes a small part of a surface keeps the old pixels of that part in the same way, see `keptBoxes`.
const SURFACES = ['canvas', 'mask'];
/**
 * The pixels a surface had before engine edits that change parts of it: the surface itself, and what each part looked like.
 * `keep` a part before it changes. It throws when there is no memory for the part, and then nothing is kept of it.
 * Everything here is of use until the surface changes somewhere that was not kept.
 */
function keptBoxes(canvas, blank = false) {
  // Select All leaves an empty layer. A rollback only has to clear it.
  const pieces = blank ? [{ x:0, y:0, width:canvas.width, height:canvas.height, canvas:null }] : [];
  const cover = (ctx, left = 0, top = 0) => {
    for (const { x, y, width, height, canvas: piece } of pieces) { ctx.clearRect(x - left, y - top, width, height); if (piece) ctx.drawImage(piece, x - left, y - top); }
  };
  /** The old pixels of a box to look at. It is blank when there is no memory for it. */
  const picture = ({ left, top, right, bottom }) => {
    const surface = createDisplayCanvas(right - left, bottom - top), ctx = context(surface);
    ctx.drawImage(canvas, -left, -top); cover(ctx, left, top);
    return { canvas: surface, context: ctx };
  };
  return {
    canvas, width: canvas.width, height: canvas.height, pieces, cover, picture,
    keep({ left, top, right, bottom }) {
      const area = { x: left, y: top, width: right - left, height: bottom - top };
      if (area.width <= 0 || area.height <= 0 || pieces.some(piece => contains(piece, area))) return;
      pieces.push({ ...area, canvas: assertCanvasMemory(picture({ left, top, right, bottom }).canvas) });
    },
    /** The kept parts, which may overlap. */
    get areas() { return pieces.map(({ x, y, width, height }) => ({ x, y, width, height })); },
    get bytes() { return blank ? 0 : pieces.reduce((total, { width, height }) => total + width * height * 4, 0); },
    read(x, y, width, height) {
      const piece = pieces.find(item => contains(item, { x, y, width, height }));
      if (piece && !piece.canvas) return new ImageData(width,height);
      if (piece) return context(piece.canvas).getImageData(x - piece.x, y - piece.y, width, height);
      const surface = picture({ left: x, top: y, right: x + width, bottom: y + height });
      try { return context(assertCanvasMemory(surface.canvas)).getImageData(0, 0, width, height); } finally { freeSurface(surface); }
    },
    restore() { cover(context(canvas)); },
  };
}
/** Kept pixels as a surface of their own. */
const wholeSurface = kept => { const { canvas } = kept, whole = createDisplayCanvas(canvas.width, canvas.height); context(whole).drawImage(canvas, 0, 0); kept.cover(context(whole)); return assertCanvasMemory(whole); };
const surfacesOf = layers => layers.flatMap(layer => SURFACES.map(key => layer[key])).filter(Boolean);
/** The kept pixels of a surface that these states have in its place. */
const partsOf = (states, surface) => [...new Set(states.flatMap(state => surfacesOf(state.layers)).filter(held => held.canvas === surface))];
const refersTo = (state, surface) => state.selection?.canvas === surface || state.layers.some(layer => SURFACES.some(key => layer[key] === surface));
// History keeps each state as its differences from the state next to it. A surface is unchanged (`same`),
// changed in one rectangle (`data`) or several (`patches`), or kept whole (`canvas`).
function surfaceBytes(surface) {
  if (!surface || surface.same) return 0;
  if (surface.patches) return surface.patches.reduce((sum, part) => sum + part.data.data.length, 0);
  return surface.data ? surface.data.data.length : surface.canvas.width * surface.canvas.height * 4;
}
const lineBytes = layer => layer.paths?.reduce((size,path) => size + 64 + 32 * path.points.length,0) ?? 0;
const packedBytes = state => state.layers.reduce((total, layer) => total + surfaceBytes(layer.canvas) + surfaceBytes(layer.mask) + lineBytes(layer), 0);
/**
 * `differingRect` between the surfaces of a snapshot and the document's. `near` in a snapshot holds what is known about
 * them: its surface and the later surface `to` differ only inside `rect`, and `exact` means that is the final answer. `pixels`
 * are those of the surface inside that `rect`, when something has read them already.
 */
function surfaceDiffs({ near }) {
  return (a, b, within = null) => {
    if (a === b) return null;
    const known = near.get(a)?.to === b ? near.get(a) : null;
    if (!within && known?.exact) return known.rect;
    const rect = differingRect(a, b, within ?? known?.rect);
    near.set(a, { to: b, rect, exact: true });
    return rect;
  };
}
function packSurface(canvas, other, differing, near) {
  if (!canvas) return null;
  if (!other || other.width !== canvas.width || other.height !== canvas.height) return { canvas };
  const rect = differing(canvas, other);
  // For a winding stroke, most of its bounding box may never have been touched.
  // Only the live canvas paired with these original tiles is known to match between them.
  if (rect && canvas.canvas === other && canvas.disjoint && rect.width * rect.height >= 512 * 512) {
    const boxes = canvas.areas.map(area => {
      const x = Math.max(rect.x, area.x), y = Math.max(rect.y, area.y);
      return { x, y, width: Math.min(rect.x + rect.width, area.x + area.width) - x,
        height: Math.min(rect.y + rect.height, area.y + area.height) - y };
    }).filter(box => box.width > 0 && box.height > 0);
    const pixels = boxes.reduce((count, box) => count + box.width * box.height, 0);
    if (pixels && pixels * 2 < rect.width * rect.height) {
      const patches = boxes.map(({ x, y, width, height }) => ({ x, y, data: canvas.read(x, y, width, height) }));
      return { rect, patches };
    }
  }
  if (rect?.width === canvas.width && rect.height === canvas.height) return { canvas: canvas.read ? wholeSurface(canvas) : canvas };
  if (!rect) return { same: true };
  const known = near.get(canvas);
  return { x: rect.x, y: rect.y, data: known?.rect === rect && known.pixels || readSurface(canvas, rect.x, rect.y, rect.width, rect.height) };
}
/** The history entry for a snapshot: its differences from `next`, the state that follows it. */
function packState({ near, ...state }, next, differing) {
  return { ...state, layers: state.layers.map(layer => {
    const other = next.layers.find(item => item.id === layer.id);
    return { ...layer, canvas: packSurface(layer.canvas, other?.canvas, differing, near), mask: packSurface(layer.mask, other?.mask, differing, near) };
  }) };
}

function colorBytes(color) {
  if (typeof color !== 'string' || !CSS.supports('color', color)) throw new TypeError('Invalid selection key color.');
  const ctx = context(createCanvas(1, 1));
  ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1);
  return ctx.getImageData(0, 0, 1, 1).data;
}

const sameCanvas = (a, b, differing) => a === b || a.width === b.width && a.height === b.height && !differing(a, b);
const samePlace = (a, b) => a.every((value, index) => value === b[index]);
const onWholePixels = ([a, b, c, d, e, f]) => a === 1 && b === 0 && c === 0 && d === 1 && Number.isInteger(e) && Number.isInteger(f);

const sameGroups = (a, b) => a.length === b.length && a.every((group, index) => ['id', 'name', 'visible', 'opacity', 'tag'].every(key => group[key] === b[index][key]));
const sameMask = (a, b, differing) => Boolean(a) === Boolean(b) && (!a || sameCanvas(a, b, differing));
function sameState(a, b, differing) {
  if (a.width !== b.width || a.height !== b.height || a.background !== b.background ||
      a.guides !== b.guides || a.resolution.xDpi !== b.resolution.xDpi || a.resolution.yDpi !== b.resolution.yDpi ||
      a.activeLayerId !== b.activeLayerId || a.layers.length !== b.layers.length ||
      Boolean(a.selection) !== Boolean(b.selection) || !sameGroups(a.groups, b.groups)) return false;
  if (a.selection) {
    const first = a.selection, second = b.selection, pixels = first.canvas.width * first.canvas.height;
    if (first.layerId !== second.layerId || !samePlace(first.transform, second.transform) || !sameCanvas(first.canvas, second.canvas, differingRect)) return false;
    if (first.mask !== second.mask) for (let i = 0; i < pixels; i++) if ((first.mask?.[i] ?? 1) !== (second.mask?.[i] ?? 1)) return false;
  }
  return a.layers.every((layer, index) => {
    const other = b.layers[index];
    return ['id', 'name', 'visible', 'opacity', 'blend', 'lockAlpha', 'clip', 'group', 'tag', 'adjustment', 'paths'].every(key => layer[key] === other[key]) && sameMask(layer.mask, other.mask, differing) && sameCanvas(layer.canvas, other.canvas, differing);
  });
}

/**
 * Whether two states save the same file. `settled` returns what is known about a layer with a floating selection drawn on it:
 * the surface `whole` that it looks like, and a `twin` of that. Null when nothing is.
 */
function sameSavedContent(a, b, differing, settled) {
  if (a.width !== b.width || a.height !== b.height || a.background !== b.background || a.layers.length !== b.layers.length ||
      a.guides !== b.guides || a.resolution.xDpi !== b.resolution.xDpi || a.resolution.yDpi !== b.resolution.yDpi || !sameGroups(a.groups, b.groups)) return false;
  return a.layers.every((layer, index) => {
    const other = b.layers[index];
    if (!['id', 'name', 'visible', 'opacity', 'blend', 'lockAlpha', 'clip', 'group', 'tag', 'adjustment', 'paths'].every(key => layer[key] === other[key]) || !sameMask(layer.mask, other.mask, differing)) return false;
    const first = a.selection?.layerId === layer.id ? a.selection : null;
    const second = b.selection?.layerId === other.id ? b.selection : null;
    if (!first && !second) return sameCanvas(layer.canvas, other.canvas, differing);
    const known = (canvas, selection) => selection ? settled(canvas, selection) ?? {} : { whole: canvas };
    const left = known(layer.canvas, first), right = known(other.canvas, second);
    if ([left.whole, left.twin].some(surface => surface && (surface === right.whole || surface === right.twin))) return true;
    if (layer.canvas === other.canvas && first?.canvas === second?.canvas && samePlace(first.transform, second.transform)) return true;
    const reach = union(first && selectionReach(first, a), second && selectionReach(second, b));
    // This stops at the first difference, so it comes before the search through the whole layer.
    if (!sameWithSelections([layer.canvas, first], [other.canvas, second], reach)) return false;
    // Where no selection draws, a saved pixel is the layer's own, so one difference there is an answer.
    const own = differing(layer.canvas, other.canvas);
    return !own || contains(reach, own);
  });
}
/** The part of the document a selection may draw on, with a margin for smoothed edges. */
function selectionReach(selection, { width, height }) {
  const { bounds } = selectionGeometry(selection), x = Math.min(width, Math.max(0, bounds.x - 2)), y = Math.min(height, Math.max(0, bounds.y - 2));
  return { x, y, width: Math.max(0, Math.min(width, bounds.x + bounds.width + 2) - x), height: Math.max(0, Math.min(height, bounds.y + bounds.height + 2) - y) };
}
/** Compare two layers with their selections drawn on them, inside `reach`. */
function sameWithSelections(a, b, reach) {
  if (!reach.width || !reach.height) return true;
  const { width, height } = a[0], strips = [a, b].map(() => createCanvas(width, Math.min(32, height)));
  for (let y = reach.y - reach.y % 32; y < reach.y + reach.height; y += 32) {
    // The last strip ends where the picture does: a turned selection gets other edge pixels on a canvas of another height.
    const stripHeight = Math.min(32, height - y);
    const [left, right] = [a, b].map(([source, selection], index) => {
      if (strips[index].height !== stripHeight) { strips[index].height = stripHeight; assertCanvasMemory(strips[index]); }
      const ctx = context(strips[index]);
      ctx.clearRect(0, 0, width, stripHeight);
      ctx.drawImage(source.canvas ?? source, 0, -y); source.cover?.(ctx, 0, y);
      paintSelection(ctx, selection, 0, -y);
      return new Uint32Array(ctx.getImageData(reach.x, 0, reach.width, stripHeight).data.buffer);
    });
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  }
  return true;
}

/** The colors a layer or group row can be tagged with, as [id, title]. A tag is only a mark on the row. */
export const LAYER_TAGS = Object.freeze([['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['purple', 'Purple'], ['gray', 'Gray']]);
const validTag = value => LAYER_TAGS.some(([id]) => id === value);
/** A tag from a file or an edit: a known id, or null for none. */
const tagOf = value => validTag(value) ? value : null;
/** Layer blend modes, as [id, label, canvas composite operation]. Paint has only normal. */
export const BLEND_MODES = [['normal', 'Normal', 'source-over'], ['multiply', 'Multiply', 'multiply'], ['screen', 'Screen', 'screen'], ['overlay', 'Overlay', 'overlay'],
  ['darken', 'Darken', 'darken'], ['lighten', 'Lighten', 'lighten'], ['color-dodge', 'Color dodge', 'color-dodge'], ['color-burn', 'Color burn', 'color-burn'],
  ['hard-light', 'Hard light', 'hard-light'], ['soft-light', 'Soft light', 'soft-light'], ['difference', 'Difference', 'difference'], ['exclusion', 'Exclusion', 'exclusion'],
  ['add', 'Add', 'lighter'], ['hue', 'Hue', 'hue'], ['saturation', 'Saturation', 'saturation'], ['color', 'Color', 'color'], ['luminosity', 'Luminosity', 'luminosity']];
const blendOperation = blend => BLEND_MODES.find(([id]) => id === blend)?.[2] ?? 'source-over';

function validateLoadedLayers(data) {
  if (!Array.isArray(data.layers) || !data.layers.length || data.layers.length > MAX_LAYERS) throw new Error('A project must contain between 1 and 64 layers.');
  if (data.background !== null && (typeof data.background !== 'string' || !CSS.supports('color', data.background))) throw new Error('Invalid project background.');
  const ids = new Set();
  for (const layer of data.layers) {
    if (!layer || typeof layer.id !== 'string' || !layer.id || ids.has(layer.id) || typeof layer.name !== 'string' ||
      typeof layer.visible !== 'boolean' || !Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1 ||
      (layer.blend !== undefined && !BLEND_MODES.some(([id]) => id === layer.blend)) ||
      ['lockAlpha', 'clip'].some(key => layer[key] !== undefined && typeof layer[key] !== 'boolean')) throw new Error('Invalid project layer.');
    ids.add(layer.id);
  }
  // Groups are flat folders: each holds a run of neighbouring layers.
  const groups = data.groups ?? [], groupIds = new Set(), closed = new Set();
  if (!Array.isArray(groups) || groups.length > MAX_LAYERS) throw new Error('Invalid project groups.');
  for (const group of groups) {
    if (!group || typeof group.id !== 'string' || !group.id || groupIds.has(group.id) || typeof group.name !== 'string' || typeof group.visible !== 'boolean' ||
      !Number.isFinite(group.opacity) || group.opacity < 0 || group.opacity > 1) throw new Error('Invalid project group.');
    groupIds.add(group.id);
  }
  let open = null;
  for (const layer of data.layers) {
    const group = layer.group ?? null;
    if (group !== null && (!groupIds.has(group) || closed.has(group))) throw new Error('Invalid project layer group.');
    if (open !== null && group !== open) closed.add(open);
    open = group;
  }
  if ([...groupIds].some(group => !data.layers.some(layer => layer.group === group))) throw new Error('A project group has no layers.');
  if (!ids.has(data.activeLayerId)) throw new Error('The project active layer is missing.');
}

function checkPngDimensions(url, width, height) {
  let header;
  try { header = atob(url.slice('data:image/png;base64,'.length, 'data:image/png;base64,'.length + 44)); }
  catch { throw new Error('A project layer contains an invalid PNG header.'); }
  const bytes = Uint8Array.from(header, character => character.charCodeAt(0));
  if (bytes.length < 24 || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte) ||
      String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') throw new Error('A project layer contains an invalid PNG header.');
  const view = new DataView(bytes.buffer);
  if (view.getUint32(8) !== 13 || view.getUint32(16) !== width || view.getUint32(20) !== height) {
    throw new Error('Project layer dimensions do not match the document.');
  }
}

/**
 * Decode a base64 PNG data URL to a bitmap. The caller closes it, which frees the decoded pixels at once. An image element
 * leaves them in the browser's image cache, which kept growing by a decoded layer per project opened.
 */
async function imageFromURL(url) {
  const start = url.indexOf(',') + 1;
  try {
    const bytes = Uint8Array.fromBase64(url.slice(start));
    return await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  } catch { throw new Error('A project layer contains an unreadable PNG.'); }
}

/** Give the pixels of RGBA `after` the transparency they have in `before`, and their old color where one of the two shows none. */
function keepAlpha(before, after) {
  // The alpha of a pixel is the highest byte of its word.
  const old = new Uint32Array(before.buffer, before.byteOffset, before.length / 4), next = new Uint32Array(after.buffer, after.byteOffset, after.length / 4);
  for (let i = 0; i < next.length; i++) {
    const was = old[i], is = next[i];
    if ((was ^ is) >>> 24) next[i] = was >>> 24 && is >>> 24 ? was & 0xff000000 | is & 0xffffff : was;
  }
}
/**
 * The same for an area of a context on the graphics card, without reading it back. `before` is a canvas in
 * which the context starts at (`dx`, `dy`), and nothing in the area may have become more transparent than it was. `scratch` is
 * two contexts of frame canvases, at least as large as the area.
 */
function keepAlphaOnCard(target, before, { x, y, width, height }, dx, dy, scratch) {
  const [color, shade] = scratch;
  for (const ctx of scratch) { ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
  // A color is stored multiplied by its alpha. Color dodge divides by one minus a shade, and black paint on white has that shade.
  shade.drawImage(target.canvas, -x, -y);
  shade.globalCompositeOperation = 'source-in'; shade.fillStyle = '#000'; shade.fillRect(0, 0, width, height);
  shade.globalCompositeOperation = 'destination-over'; shade.fillStyle = '#fff'; shade.fillRect(0, 0, width, height);
  color.fillStyle = '#000'; color.fillRect(0, 0, width, height); color.drawImage(target.canvas, -x, -y);
  color.globalCompositeOperation = 'color-dodge'; color.drawImage(shade.canvas, 0, 0);
  color.globalCompositeOperation = 'destination-in'; color.drawImage(before, -x - dx, -y - dy);
  target.save(); target.resetTransform(); target.globalAlpha = 1; target.globalCompositeOperation = 'source-over';
  target.clearRect(x, y, width, height); target.drawImage(color.canvas, 0, 0, width, height, x, y, width, height); target.restore();
}
function cropMask(mask, stride, { x, y, width, height }) {
  const cropped = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) cropped.set(mask.subarray((y + row) * stride + x, (y + row) * stride + x + width), row * width);
  return cropped;
}
/** Parts of a height as [top, rows]. Bytes of a whole large picture take longer to get than to look at. */
function* bands(width, height) { const most = Math.max(1, Math.floor(2 ** 20 / width)); for (let top = 0; top < height; top += most) yield [top, Math.min(most, height - top)]; }
/** An edit of an area with more pixels than this, or of most of the picture, is made on a copy of the picture first, in steps. */
const DRAWN_AT_ONCE = 2 ** 22;
/** Steps that copy a picture onto an empty canvas of its size. Each is carried out at once, so that the window can respond in between. */
function* copyInto(ctx, source) {
  const { width, height } = source, rows = Math.max(1, Math.floor(2 ** 23 / width));
  for (let y = 0; y < height; y += rows) {
    const down = Math.min(rows, height - y);
    ctx.drawImage(source, 0, y, width, down, 0, y, width, down); drawNow(ctx.canvas);
    yield;
  }
}
/** The lowest and highest x of the sides of a polygon between two heights, or null when none is there. */
function sidesBetween(points, top, bottom) {
  let low = Infinity, high = -Infinity;
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length];
    if (Math.max(a.y, b.y) < top || Math.min(a.y, b.y) > bottom) return;
    for (const [from, to] of [[a, b], [b, a]]) {
      const x = from.y === to.y ? from.x : from.x + (Math.min(bottom, Math.max(top, from.y)) - from.y) * (to.x - from.x) / (to.y - from.y);
      low = Math.min(low, x); high = Math.max(high, x);
    }
  });
  return low > high ? null : [low, high];
}
/** The pixels of `area` that a polygon covers at least half of, as a region of that size. It is drawn whole, because a part of it can come out with other edge pixels. */
function polygonArea(polygon, { x, y, width, height }) {
  const ctx = context(createCanvas(width, height)), region = new Region(width, height), points = polygon.map(point => ({ x: point.x - x, y: point.y - y }));
  ctx.beginPath();
  points.forEach((point, index) => ctx[index ? 'lineTo' : 'moveTo'](point.x, point.y));
  ctx.closePath();
  ctx.fill();
  for (const [top, rows] of bands(width, height)) {
    // Nothing is drawn further than a pixel from the sides.
    const sides = sidesBetween(points, top - 1, top + rows + 1), left = sides && Math.max(0, Math.floor(sides[0]) - 1 & -32), right = sides && Math.min(width, Math.ceil(sides[1]) + 1);
    if (!sides || left >= right) continue;
    const { buffer } = ctx.getImageData(left, top, right - left, rows).data;
    region.take(new Int32Array(buffer), { x: left, y: top, width: right - left, height: rows }); buffer.transfer?.(0);
  }
  ctx.canvas.width = ctx.canvas.height = 0;
  return region;
}

// What renderTo() keeps from one call to the next.
const SCRATCH = ['_compositeScratch', '_maskScratch', '_scratchLayer', '_scratchBrushed'];
export class PaintDocument extends EventTarget {
  constructor(width = DEFAULT_DOCUMENT_SIZE.width, height = DEFAULT_DOCUMENT_SIZE.height) {
    super();
    this._undo = [];
    this._redo = [];
    this._transaction = null;
    this._encoded = new Map();
    this._surfaceVersions = new WeakMap();
    // For a mask, a box that holds all that is painted on it, or null when it is empty. Masks that nothing is known about are not in here.
    this._maskBoxes = new WeakMap();
    this.newDocument(width, height);
  }

  get activeLayer() { return this.layers.find(layer => layer.id === this.activeLayerId); }
  // Layers and layer masks, which each hold a document sized surface and count toward the document limits.
  get _surfaces() { return this.layers.reduce((count, layer) => count + (layer.mask ? 2 : 1), 0); }
  get canUndo() { return Boolean(this._selectionSession) || this._undo.length > 0; }
  get canRedo() { return this._redo.length > 0; }
  get hasSelectionSession() { return Boolean(this._selectionSession); }
  get revision() { return this._revision; }
  get dirty() { return this._revision !== this._savedRevision; }
  get hasSjLayerSettings() {
    return Boolean(this.guides) || this.layers.some(layer => layer.paths || layer.adjustment || layer.blend !== 'normal' || layer.clip || layer.lockAlpha || layer.tag || layer.mask || layer.group);
  }
  get needsLayeredSave() {
    return this.layers.length > 1 || !this.activeLayer.visible || this.activeLayer.opacity !== 1 || this.hasSjLayerSettings;
  }
  set dirty(value) {
    if (!value) this.markSaved();
    else if (!this.dirty) this._revision = this._nextRevision++;
  }
  markSaved(revision = this._revision) {
    if (!Number.isInteger(revision) || revision < this._documentStartRevision || revision >= this._nextRevision) return;
    this._savedRevision = revision;
    this._changed();
  }

  assertSelectionSize(width, height) {
    const [w, h] = dimensions(width, height);
    assertDocumentBudget(this.width, this.height, this._surfaces, w * h);
    return [w, h];
  }

  captureEditTarget() {
    const selection = this.selection;
    return Object.freeze({ document: this, generation: this._documentStartRevision, revision: this._revision,
      epoch: this._editEpoch, layer: this.activeLayer, layerId: this.activeLayerId, canvas: this.activeLayer?.canvas,
      selection, selectionCanvas: selection?.canvas, mask: selection?.mask, transform: selection?.transform,
      x: selection?.x, y: selection?.y, width: selection?.width, height: selection?.height,
      selectionLayerId: selection?.layerId, transaction: this._transaction });
  }
  matchesEditTarget(target) {
    const current = this.captureEditTarget();
    return Boolean(target) && Object.keys(current).every(key => current[key] === target[key]);
  }

  _changed() {
    // Nobody hears of a change that may still be put back.
    if (this._settlement) this._settlement.announce = true;
    else this.dispatchEvent(new Event('change'));
  }
  /** The document as it is now. It refers to the surfaces, so taking one costs next to nothing. */
  _snapshot() {
    return { ...this._current(), revision: this._revision, near: new Map(),
      layers: this.layers.map(layer => ({ ...layer })), groups: this.groups.map(group => ({ ...group })) };
  }
  /** Every snapshot that a cancel or a failure could still bring back. */
  _heldStates() {
    const owners = [this._transaction, this._selectionSession];
    for (let held = this._settlement; held; held = held.outer) owners.push(held, held.session, held.transaction);
    return [...new Set(owners.map(owner => owner?.before).filter(Boolean))];
  }
  /** Those of them that have this as the pixels or the mask of a layer. */
  _statesWith(surface) { return this._heldStates().filter(state => surfacesOf(state.layers).includes(surface)); }
  /**
   * The surface an engine edit writes to. `area` holds every pixel the edit may change, null for all of them. When something
   * else refers to the layer's surface, its old pixels stay: those of a small area are kept apart, see `keptBoxes`, and for
   * a larger one the layer gets a copy of its own. In an edit that outside code began the layer keeps its surface, because
   * that code may hold it, and everything else gets the copy.
   * Pass `keep: false` when the edit replaces all pixels, also those outside `area`, which then have to come out the same.
   * The surface is then empty when it is another one than before, and otherwise not defined.
   * Throws before anything changes when there is no memory, also when a bitmap still shares the pixels of the surface.
   */
  _writable(layer, key, area, options) { return this._write(layer, key, area, options).canvas; }
  /** `_writable` as { canvas, old }: `old` has the pixels from before the edit, when something still refers to them. */
  _write(layer, key, area = null, { keep = true, exact = false, pixels, made, blank = false } = {}) {
    const current = layer[key];
    if (this._transaction?.handed?.has(current)) this._detach([current]);
    const states = this._heldStates(), rect = area ?? { x: 0, y: 0, width: current.width, height: current.height };
    const chosen = [this.selection, ...states.map(state => state.selection)].some(selection => selection?.canvas === current);
    const referring = states.filter(state => refersTo(state, current)), parts = partsOf(states, current);
    // Two passes over the pixels cost more than one copy when most of them change.
    const apart = !chosen && ((blank && !parts.length) || (keep && area && area.width * area.height * 2 <= current.width * current.height));
    let next = current, old = null;
    if ((chosen || referring.length || parts.length) && !apart) { next = layer[key] = keep ? copy(current) : made ?? createCanvas(current.width, current.height); old = current; }
    else {
      assertCanvasMemory(current);
      if (referring.length) parts.push(old = keptBoxes(current, blank));
      for (const kept of parts) kept.keep({ left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height });
      if (old) for (const state of referring) for (const item of state.layers) for (const name of SURFACES) if (item[name] === current) item[name] = old;
    }
    const later = states.map(state => [...state.near].filter(([, known]) => known.to === current));
    const painted = this._maskBoxes.get(current);
    if (next === current) this._forget(current);
    this._touch(next);
    if (painted !== undefined && keep) this._maskBoxes.set(next, union(painted, rect));
    for (const [index, state] of states.entries()) {
      for (const [surface, known] of later[index]) state.near.set(surface, { to: next, rect: union(known.rect, rect), exact: false });
      if (referring.includes(state)) state.near.set(old, { to: next, rect, exact, pixels });
    }
    return { canvas: next, old };
  }
  /**
   * Give a surface that a state refers to back to the document. Where only parts of it were kept, it gets those back.
   * `undoing` is for a failed `attempt`: then every other state is older, and what it kept is right once the surface is back.
   */
  _giveBack(kept, state, undoing) {
    const { canvas } = kept, states = [state, ...this._heldStates()];
    // Only inside an `attempt` does something else still need what the surface holds now. That takes memory, and without it the
    // `attempt` puts everything back. What was kept earlier than these pixels has them already, so `cancel` takes none.
    if (states.some(other => refersTo(other, canvas))) return wholeSurface(kept);
    if (!undoing) for (const part of partsOf(states, canvas)) if (part !== kept) for (const { x, y, width, height } of kept.areas) part.keep({ left: x, top: y, right: x + width, bottom: y + height });
    this._touch(canvas); this._forget(canvas);
    kept.restore();
    return canvas;
  }
  /** Let code outside the engine write to the surfaces of these layers until the open edit ends. */
  _handOver(layers) {
    // This must come before any copy is made of what the parts keep.
    if (this._transaction.kept) this._copyKept();
    const handed = this._transaction.handed ??= new Set(), surfaces = surfacesOf(layers).filter(surface => !handed.has(surface));
    this._detach(surfaces);
    for (const surface of surfaces) { this._touch(surface); handed.add(surface); }
  }
  /** Give everything but the layers that refers to one of these surfaces, or to kept pixels of it, a copy. All copies are made first. */
  _detach(surfaces) {
    const states = this._heldStates(), copies = new Map();
    for (const surface of surfaces) {
      if (this.selection?.canvas === surface || states.some(state => refersTo(state, surface))) copies.set(surface, copy(surface));
      for (const kept of partsOf(states, surface)) copies.set(kept, wholeSurface(kept));
      assertCanvasMemory(surface);
    }
    if (copies.has(this.selection?.canvas)) this.selection = makeSelection({ ...this.selection, canvas: copies.get(this.selection.canvas) });
    this._swapHeld(states, copies);
    for (const surface of surfaces) this._forget(surface);
  }
  /** Put other surfaces with the same pixels in the place of what these states refer to. */
  _swapHeld(states, copies) {
    for (const state of states) {
      if (copies.has(state.selection?.canvas)) state.selection = makeSelection({ ...state.selection, canvas: copies.get(state.selection.canvas) });
      for (const held of state.layers) for (const name of SURFACES) held[name] = copies.get(held[name]) ?? held[name];
    }
  }
  /** Say that a layer surface's pixels have changed, or may change from here on. The saved PNG of it can no longer be used. */
  _touch(surface) {
    this._surfaceVersions.set(surface, (this._surfaceVersions.get(surface) ?? 0) + 1);
    this._encoded.delete(surface); this._maskBoxes.delete(surface);
  }
  /** A box that holds all that is painted on a mask, or null when it is empty. */
  _maskBox(mask) {
    if (!this._maskBoxes.has(mask)) this._maskBoxes.set(mask, differingRect(mask, null));
    return this._maskBoxes.get(mask);
  }
  /** Whether nothing is painted on a mask, so it need not be drawn. False when that is not known. */
  _isClear(mask) {
    // Code outside the engine may be writing to it, unless the state from before the edit still refers to it.
    return this._maskBoxes.get(mask) === null && (!this._transaction?.outside || refersTo(this._transaction.before, mask));
  }
  /** Say where a new surface differs from the one it takes the place of, so that nothing has to look for it. */
  _noteChange(surface, next, rect) { for (const { near } of this._heldStates()) near.set(surface, { to: next, rect, exact: true }); }
  /** Drop what is known about a surface whose pixels change in place. */
  _forget(surface) {
    for (const { near } of this._heldStates()) for (const [other, known] of near) if (other === surface || known.to === surface) near.delete(other);
    const session = this._selectionSession;
    if (session) session.settled = session.settled.filter(known => known.rest !== surface && known.whole !== surface).map(known => known.twin === surface ? { ...known, twin: null } : known);
  }
  /**
   * Remember that the layer pixels `rest` with this selection drawn on them are the pixels of `whole`. `twin` is another surface
   * with those pixels. `divided` says that each pixel of the layer went to one of the two, by the mask of the selection.
   */
  _rememberSettled(rest, { canvas, transform }, whole, { twin = null, divided = false } = {}) {
    const session = this._selectionSession;
    if (session) session.settled = [...session.settled.filter(known => known !== this._settledEntry(rest, { canvas, transform })).slice(-1), { rest, canvas, transform, whole, twin, divided }];
  }
  _settledEntry(rest, { canvas, transform }) {
    return this._selectionSession?.settled.find(known => known.rest === rest && known.canvas === canvas && samePlace(known.transform, transform)) ?? null;
  }
  _settled(rest, selection) { return this._settledEntry(rest, selection)?.whole ?? null; }
  /** Whether the document would save the same file as a snapshot. */
  _sameSaved(state) { return sameSavedContent(state, this._current(), surfaceDiffs(state), (rest, selection) => this._settledEntry(rest, selection)); }
  setGuides(value) {
    const guides = readGuides(value);
    if (JSON.stringify(guides) === JSON.stringify(this.guides)) return;
    this._edit('Perspective guides', () => { this.guides = guides; });
  }
  _current() { return { guides: this.guides, width: this.width, height: this.height, background: this.background, resolution: this.resolution,
    activeLayerId: this.activeLayerId, layers: this.layers, groups: this.groups, selection: this.selection, placement: this.placement }; }
  /** Say that the paint is at other places in the picture than before. Whoever keeps a place compares `placement`, which an undo brings back. */
  _moved() { this.placement = {}; }
  _restore(state, { undoing = false } = {}) {
    this.width = state.width;
    this.height = state.height;
    this.background = state.background;
    this.resolution = state.resolution;
    this.placement = state.placement; this.guides = state.guides;
    this.activeLayerId = state.activeLayerId;
    this._revision = state.revision;
    const given = new Map(), give = surface => { if (!surface?.canvas) return surface; if (!given.has(surface)) given.set(surface, this._giveBack(surface, state, undoing)); return given.get(surface); };
    // A restored state is removed from its stack and becomes exclusively owned by the document.
    this.layers = state.layers.map(layer => ({ ...layer, canvas: give(layer.canvas), mask: give(layer.mask) }));
    this.groups = state.groups;
    this.selection = state.selection;
  }
  _retainedSnapshotBytes() {
    const live = new Set(this.layers.flatMap(layer => SURFACES.map(key => layer[key]))), settlement = this._settlement;
    const history = states => [...new Set(states)].reduce((total, state) => total + packedBytes(state), 0);
    // A snapshot counts its selection and the layer surfaces that the document no longer has.
    const held = state => !state ? 0 : state.layers.flatMap(layer => SURFACES.map(key => layer[key])).reduce((total, canvas) => total + (!canvas || live.has(canvas) ? 0 : canvas.bytes ?? surfaceBytes({ canvas })), 0) +
      (state.selection ? surfaceBytes(state.selection) + (state.selection.mask?.byteLength ?? 0) : 0);
    // History retains its own cap. Cancellable snapshots have distinct owners,
    // each bounded by the document limit, and never evict pre-session history.
    return {
      history: history([...this._undo, ...this._redo]),
      selection: held(this._selectionSession?.before),
      gesture: held(this._transaction?.before),
      settlement: held(settlement?.before) + history([...(settlement?.undo ?? []), ...(settlement?.redo ?? [])]),
    };
  }
  _trimHistory() {
    // An enclosing command may still fail, so keep its original history available.
    if (this._settlement) { this._settlement.trim = true; return; }
    let total = this._retainedSnapshotBytes().history;
    // The latest edit stays whatever its size. Undo and redo move steps across and drop none, so every undo can be redone.
    while (total > HISTORY_LIMIT && this._undo.length > 1) total -= packedBytes(this._undo.shift());
  }
  /**
   * Run document methods that belong together. If one fails, for example because there is no memory for a copy, all of it is
   * put back. That takes no memory: every surface the document has now is kept, or a copy of it, or the old pixels of what changes.
   *
   * In an open edit that `begin` started, code outside the engine keeps the canvas it paints on while document methods run.
   * After a failure the document may have a copy in its place, with what was painted before the methods ran. The old canvas is
   * then no longer part of the document: get `paintCanvas` again, or cancel the edit. What that code itself paints inside
   * `callback`, in an edit that was open already, is not put back.
   */
  attempt(callback) {
    if (this._transaction?.outside) {
      // The document methods may change any layer, and after them outside code may too.
      this._handOver(this.layers);
    }
    const outer = this._settlement ?? null, session = this._selectionSession, transaction = this._transaction;
    const held = this._settlement = { outer, before: this._snapshot(), session, changed: session?.changed, settled: session?.settled, label: session?.label,
      transaction, stage: { ...transaction }, undo: this._undo.slice(), redo: this._redo.slice(), maskEditing: this._maskEditing };
    let done = false;
    try {
      const result = callback();
      done = true;
      return result;
    } finally {
      this._settlement = outer;
      if (!done) {
        // An edit that began in here goes first. A stroke painted on a surface that the state from before may refer to.
        if (this._transaction && this._transaction !== transaction) { this._transaction.kept?.restore(); this._releaseKept(); }
        this._selectionSession = session;
        if (session) Object.assign(session, { changed: held.changed, settled: held.settled, label: held.label });
        this._transaction = transaction;
        if (transaction) Object.assign(transaction, held.stage);
        this._restore(held.before, { undoing: true });
        if (transaction?.outside) for (const surface of surfacesOf(this.layers)) { this._touch(surface); transaction.handed.add(surface); }
        this._undo = held.undo; this._redo = held.redo; this._maskEditing = held.maskEditing;
        this._letGo();
        this._editEpoch++;
      } else if (held.trim) this._trimHistory();
      if (held.announce || !done) this._changed();
    }
  }
  /** Let go of the surfaces of an edit that was taken back. */
  _letGo() {
    const current = this._current();
    for (const { near } of this._heldStates()) for (const [surface, known] of near) if (!refersTo(current, known.to)) near.delete(surface);
  }
  _edit(label, callback, { selection = false, finishSelection = false, paint = false } = {}) {
    return this.attempt(() => {
      if (!selection && this._selectionSession) this.commitSelection();
      const ownTransaction = !this._transaction;
      if (ownTransaction) this._open(label, { paint });
      const value = callback();
      this._editEpoch++;
      if (ownTransaction) this.commit();
      else {
        if (this._transaction.selectionGesture) this._noteDrag();
        else if (this._selectionSession) this._refreshSelectionRevision(this._transaction.before);
        this._changed();
      }
      if (selection && this._selectionSession && (finishSelection || !this.selection)) this.commitSelection();
      return value;
    });
  }
  /**
   * Begin an edit in which code outside the engine writes to canvases itself. `paint` marks an edit that draws on the
   * active layer, which is what alpha lock restricts. Until it ends, that code may write only to the active layer's
   * pixels or mask. Document methods may change anything. `adds` says that nothing gets more transparent in a paint edit, so
   * that a locked layer can be shown without reading it back from the graphics card.
   */
  begin(label = 'Edit', { paint = false, adds = false } = {}) {
    if (this._transaction?.outside) {
      // Whoever joins an open edit says nothing about where it paints.
      if (this._transaction.kept) this._handOver([this.activeLayer]);
      return;
    }
    this.attempt(() => {
      if (!this._transaction) { this._open(label, { paint }); this._transaction.adds = adds; }
      this._handOver(this._transaction.paint ? [this.activeLayer] : this.layers);
      this._transaction.outside = true;
    });
  }
  /**
   * Begin a paint edit for a stroke that says where it paints. Returns the pixels `paintCanvas` has now, see
   * `createKeptPixels`. Until the edit ends, the stroke calls `keep` on them with a box around each change before it makes
   * it, and changes nothing else. `options` go to `createKeptPixels`. Only what it paints is then copied and compared, whatever the size of the picture.
   */
  beginStroke(label, options) {
    if (!this.maskEditing && (this.activeLayer.paths || this.activeLayer.adjustment))
      throw new Error('Add a paint layer to draw, or use the layer menu to edit this layer.');
    const canvas = this.paintCanvas;
    // An edit or a selection that is open already has its own hold on the pixels, so the stroke gets a second one.
    if (this._transaction || this.selection || this._selectionSession) {
      this.begin(label, { paint: true });
      const kept = createKeptPixels(canvas, options);
      (this._transaction.lent ??= []).push(kept);
      return kept;
    }
    assertCanvasMemory(canvas);
    this._open(label, { paint: true });
    const kept = createKeptPixels(canvas, options), { before } = this._transaction;
    Object.assign(this._transaction, { outside: true, kept, still: options?.still, maskBox: this._maskBoxes.get(canvas) });
    this._touch(canvas); this._forget(canvas);
    for (const held of before.layers) for (const key of SURFACES) if (held[key] === canvas) held[key] = kept;
    return kept;
  }
  /** Copy the whole surface a stroke paints on, as it was before, for every state that needs it. Call before anything else than that stroke may write to it. */
  _copyKept() {
    const { kept } = this._transaction;
    if (!kept) return;
    // The stroke goes on with these.
    (this._transaction.lent ??= []).push(kept);
    const { canvas } = kept, states = this._heldStates(), whole = wholeSurface(kept);
    // An `attempt` from before the stroke can refer to the surface itself, or to other parts that were kept of it.
    this._swapHeld(states, new Map([[kept, whole], [canvas, whole], ...partsOf(states, canvas).filter(part => part !== kept).map(part => [part, wholeSurface({ canvas: whole, cover: part.cover })])]));
    (this._transaction.handed ??= new Set()).add(canvas);
    this._transaction.kept = null;
  }
  /** Free the old pixels that strokes of the open edit kept, and what it was shown with. */
  _releaseKept() { const { kept, lent = [] } = this._transaction; for (const held of [kept, ...lent]) held?.release(); this._freeLockScratch(); }
  _open(label, { paint = false } = {}) {
    assertDocumentBudget(this.width, this.height, this._surfaces, this.selection ? this.selection.canvas.width * this.selection.canvas.height : 0);
    this._transaction = { label, before: this._snapshot(), paint: Boolean(paint), outside: false, kept: null, selectionUpdated: false, changed: this._selectionSession?.changed };
    this._editEpoch++;
  }
  _refreshSelectionRevision(before) {
    const session = this._selectionSession;
    if (!session) return;
    session.changed = !this._sameSaved(session.before);
    if (!session.changed) this._revision = session.before.revision;
    else this._revision = this._sameSaved(before) ? before.revision : this._nextRevision++;
    if (this._transaction) this._transaction.selectionUpdated = true;
  }
  /**
   * A frame of a drag takes the selection as changed whenever it is away from where the drag began. Comparing pixels is too
   * slow for every frame, so `commit` does that once, at the end.
   */
  _noteDrag() {
    const { before, selectionGesture: { source, changed } } = this._transaction, session = this._selectionSession;
    const away = this.selection?.canvas !== source.canvas || !samePlace(source.transform, this.selection.transform);
    if (session) session.changed = changed || away;
    this._revision = away ? this._nextRevision++ : before.revision;
  }
  /** The whole pixels of the document that a { left, top, right, bottom } box touches. */
  _pixelRect({ left, top, right, bottom }) {
    const x = Math.max(0, Math.floor(left)), y = Math.max(0, Math.floor(top));
    return { x, y, width: Math.max(0, Math.min(this.width, Math.ceil(right)) - x), height: Math.max(0, Math.min(this.height, Math.ceil(bottom)) - y) };
  }
  /** Finish the open edit and put it in the history. An edit that cannot be committed is cancelled, or put back by the `attempt` it runs in. */
  commit() {
    if (!this._transaction) return;
    try { this._commit(); }
    catch (error) { if (!this._settlement) this.cancel(); throw error; }
  }
  _commit() {
    // An `attempt` around this can still bring back what came before the stroke.
    if (this._settlement) this._copyKept();
    const { before, outside, kept, maskBox } = this._transaction;
    for (const layer of this.layers) if (layer.adjustment || layer.paths) {
      const was = before.layers.find(l => l.id === layer.id);
      if (!was || layer.canvas === was.canvas || this._transaction.remapped || layer.paths !== was.paths) continue;
      throw new Error(layer.paths ? 'Use Vector lines to edit this layer, or rasterize it first.' : 'Choose a paint layer or add a new one to draw on.');
    }
    // What was found while outside code could still write may no longer hold.
    if (outside) {
      for (const layer of this.layers) for (const key of SURFACES) this._forget(layer[key]);
      // Outside code wrote to these until now.
      for (const surface of [...this._transaction.handed ?? [], ...kept ? [kept.canvas] : []]) this._touch(surface);
      if (kept && maskBox !== undefined) this._maskBoxes.set(kept.canvas, kept.areas.reduce(union, maskBox));
    }
    assertDocumentBudget(this.width, this.height, this._surfaces, this.selection ? this.selection.canvas.width * this.selection.canvas.height : 0);
    const differing = surfaceDiffs(before);
    this._applyAlphaLock(differing);
    if (this._selectionSession) {
      if (this._transaction.label !== 'Commit selection') this._selectionSession.label = this._transaction.label;
      if (!this._transaction.selectionUpdated) this._refreshSelectionRevision(before);
    }
    else {
      const current = this._current();
      if (!sameState(before, current, differing)) {
        if (!this._sameSaved(before)) this._revision = this._nextRevision++;
        before.label = this._transaction.label;
        this._undo.push(packState(before, current, differing));
        this._redo = [];
        this._trimHistory();
      }
    }
    this._releaseKept();
    this._transaction = null;
    this._editEpoch++;
    this._changed();
  }
  /** The layer's pixels before the open paint edit, as a surface or as kept pixels, when alpha lock restricts that edit. */
  _lockedBase(layer) {
    if (!this._transaction?.paint || !layer.lockAlpha) return null;
    const base = this._transaction.before.layers.find(item => item.id === layer.id)?.canvas;
    // There is nothing to restrict on a layer this edit has not written to.
    return base && base !== layer.canvas && base.width === layer.canvas.width && base.height === layer.canvas.height ? base : null;
  }
  // Alpha lock: a paint edit may recolor pixels but not change how transparent they are.
  _applyAlphaLock(differing) {
    const layer = this.activeLayer, base = layer && this._lockedBase(layer);
    if (!base) return;
    const changed = differing(base, layer.canvas);
    if (!changed) return;
    const { x, width, height } = changed, ctx = context(this._writable(layer, 'canvas', changed));
    for (const [top, rows] of bands(width, height)) {
      const y = changed.y + top, image = ctx.getImageData(x, y, width, rows);
      keepAlpha(readSurface(base, x, y, width, rows).data, image.data);
      ctx.putImageData(image, x, y);
    }
  }
  /** The layer a clipped layer is clipped to: the nearest layer below that is not itself clipped. */
  _clipBase(layer) {
    if (!layer.clip) return null;
    for (let index = this.layers.indexOf(layer) - 1; index >= 0; index--) if (!this.layers[index].clip) return this.layers[index];
    return null;
  }
  /** Take the open edit back. This is also the way out when there is no memory, so it must not need any. */
  cancel() {
    if (!this._transaction) return;
    const { before, changed } = this._transaction;
    this._restore(before);
    this._releaseKept();
    this._transaction = null;
    if (this._selectionSession) { this._letGo(); this._selectionSession.changed = changed; }
    this._editEpoch++;
    this._changed();
  }
  _startSelection(label, callback) {
    return this.attempt(() => {
      this.commitSelection();
      if (this._transaction) this.commit();
      this._selectionSession = { before: this._snapshot(), changed: false, settled: [] };
      return this._edit(label, callback, { selection: true });
    });
  }
  commitSelection() {
    const session = this._selectionSession;
    if (!session) {
      if (this.selection) this._edit('Deselect', () => this._stampSelection());
      return false;
    }
    return this.attempt(() => {
      if (this._transaction) this.commit();
      this._open('Commit selection');
      this._stampSelection(); this.commit();
      this._selectionSession = null;
      if (session.changed) {
        session.before.label = session.label ?? 'Selection';
        this._undo.push(packState(session.before, this._current(), surfaceDiffs(session.before)));
        this._redo = [];
        this._trimHistory();
      }
      this._editEpoch++;
      this._changed();
      return session.changed;
    });
  }
  cancelSelection() {
    if (!this._selectionSession) return false;
    if (this._transaction) this.cancel();
    const { before } = this._selectionSession;
    this._selectionSession = null;
    this._restore(before);
    this._editEpoch++;
    this._changed();
    return true;
  }
  undo() {
    if (this._transaction) this.cancel();
    if (this._selectionSession && !this._selectionSession.changed) { this.cancelSelection(); return; }
    this._step('_undo', '_redo');
  }
  redo() {
    if (this._transaction) this.cancel();
    this._step('_redo', '_undo');
  }
  /** Commit a changed selection, or drop one that changed nothing, and move the newest entry of one history stack to the other. */
  _step(from, to) {
    const swap = this.attempt(() => {
      if (this._selectionSession?.changed) this.commitSelection();
      else this.cancelSelection();
      return this[from].length ? this._readSwap(this[from].at(-1)) : null;
    });
    if (!swap) return;
    // From here on nothing needs memory.
    this[from].pop();
    this[to].push(swap.inverse);
    this._applySwap(swap);
    this._editEpoch++;
    this._changed();
  }
  /** Everything it takes to make the document the state a history entry holds, with `inverse` the entry that reverses the step. */
  _readSwap(entry) {
    const invert = (surface, live) => !live ? null
      : surface?.patches ? { rect: surface.rect, patches: surface.patches.map(part => invert(part, live)) }
      : surface?.data ? { x: surface.x, y: surface.y, data: context(live).getImageData(surface.x, surface.y, surface.data.width, surface.data.height) }
      : surface?.same ? { same: true } : { canvas: live };
    const targets = new Map();
    const inverse = { ...this._current(), label: entry.label, revision: this._revision, layers: this.layers.map(layer => {
      const held = entry.layers.find(item => item.id === layer.id);
      for (const key of SURFACES) if (held?.[key]?.data || held?.[key]?.patches) targets.set(layer[key], this.selection?.canvas === layer[key] ? copy(layer[key]) : assertCanvasMemory(layer[key]));
      return { ...layer, canvas: invert(held?.canvas, layer.canvas), mask: invert(held?.mask, layer.mask) };
    }) };
    return { entry, inverse, targets };
  }
  _applySwap({ entry, targets }) {
    // Unchanged and partly changed surfaces stay the document's own canvases. Whole surfaces move out of the entry.
    const resolve = (surface, layer, key) => {
      if (!surface) return null;
      if (surface.canvas) return surface.canvas;
      if (surface.data || surface.patches) {
        const rect = surface.rect ?? { x: surface.x, y: surface.y, width: surface.data.width, height: surface.data.height };
        layer[key] = targets.get(layer[key]);
        const out = context(this._writable(layer, key, rect));
        for (const { x, y, data } of surface.patches ?? [surface]) out.putImageData(data, x, y);
      }
      return layer[key];
    };
    const lives = new Map(this.layers.map(layer => [layer.id, layer]));
    this._restore({ ...entry, layers: entry.layers.map(held => {
      const live = lives.get(held.id);
      return { ...held, canvas: resolve(held.canvas, live, 'canvas'), mask: resolve(held.mask, live, 'mask') };
    }) });
  }
  /** Labels of the edits in history, oldest first, and how many of them are applied. */
  get history() {
    const label = entry => entry.label ?? 'Edit';
    return { labels: [...this._undo.map(label), ...this._redo.map(label).reverse()], index: this._undo.length };
  }
  /** Undo or redo until `index` edits are applied. Without memory for a step it throws and stays at the last one that fitted, a state from the history like any other. */
  historyJump(index) {
    const total = this._undo.length + this._redo.length;
    if (!Number.isInteger(index) || index < 0 || index > total) throw new RangeError('History step is out of range');
    if (this._transaction) this.cancel();
    if (this._selectionSession?.changed) this.commitSelection();
    else if (this._selectionSession) this.cancelSelection();
    index = Math.min(index, this._undo.length + this._redo.length);
    while (this._undo.length > index) this.undo();
    while (this._undo.length < index) this.redo();
  }

  newDocument(width = DEFAULT_DOCUMENT_SIZE.width, height = DEFAULT_DOCUMENT_SIZE.height) {
    const size = assertDocumentBudget(width, height, 1), canvas = createCanvas(...size);
    [this.width, this.height] = size; this._moved();
    this.background = '#ffffff';
    this.resolution = normalizeResolution(); this.guides = null;
    this.layers = [{ id: id(), name: 'Layer 1', visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: false, tag: null, group: null, mask: null, canvas }];
    this.activeLayerId = this.layers[0].id;
    this.groups = [];
    this.selection = null;
    this.selectionTransparent ??= false;
    this.selectionKeyColor ??= '#ffffff';
    this._maskEditing = false;
    this._undo = [];
    this._redo = [];
    this._transaction = null;
    this._selectionSession = null;
    this._editEpoch = (this._editEpoch ?? 0) + 1;
    this._compositeScratch = this._maskScratch = null;
    this._encoded.clear();
    this._nextRevision ??= 1;
    this._revision = this._savedRevision = this._documentStartRevision = this._nextRevision++;
    this._changed();
  }

  /** The pixels of `composite` for a search: the active layer's own canvas where that holds the same ones, and otherwise a band of rows drawn when it is read. */
  searchPixels({ onlyActive = false } = {}) {
    const layer = this.activeLayer, { width, height, selection } = this;
    if (onlyActive && !selection && this.layerShown(layer) && this.layerOpacity(layer) === 1 && !layer.mask) return { ...canvasPixels(layer.canvas, context(layer.canvas)), rawLayer: true };
    if (selection && !onWholePixels(selection.transform)) {
      // The smoothed edge of a turned selection depends on where the canvas ends.
      const whole = this.composite({ onlyActive });
      return canvasPixels(whole, context(whole));
    }
    const band = createCanvas(width, BAND), strip = canvasPixels(band, context(band));
    const scratch = {};
    return { width, height, read: (top, rows, use) => {
      this._renderApart(context(band), { onlyActive, part: { x: 0, y: top, width, height: BAND, scale: 1 } }, scratch);
      strip.read(0, rows, use);
    } };
  }
  /** The color the picture shows at a pixel, as a #rrggbb string. */
  colorAt(x, y) { return this.colorReader()(x, y); }
  /**
   * `colorAt` for many pixels one after the other. What it has to draw first, which can be the whole picture, is drawn again only after an edit.
   * With `clear` a fully transparent pixel gives that instead of a color.
   */
  colorReader({ clear } = {}) {
    let drawn = null, pixels = null;
    return (x, y) => {
      if (!this.matchesEditTarget(drawn)) { drawn = this.captureEditTarget(); pixels = this.searchPixels(); }
      let word = 0;
      pixels.read(y, 1, words => { word = words[x]; });
      if (clear && !(word >>> 24)) return clear;
      return `#${[0, 8, 16].map(shift => (word >>> shift & 255).toString(16).padStart(2, '0')).join('')}`;
    };
  }

  /** `renderTo`, exactly, with scratch surfaces that are kept in `scratch`, so that the display keeps its own, which can have another size. */
  _renderApart(ctx, options, scratch) {
    const held = {};
    for (const name of SCRATCH) { held[name] = this[name]; this[name] = scratch[name]; }
    try { this.renderTo(ctx, { ...options, exact: true }); }
    finally { for (const name of SCRATCH) { scratch[name] = this[name]; this[name] = held[name]; } }
  }
  composite({ includeSelection = true, onlyActive = false } = {}) {
    const canvas = createCanvas(this.width, this.height), scratch = {};
    try { this._renderApart(context(canvas), { includeSelection, onlyActive }, scratch); }
    finally { for (const held of [scratch._compositeScratch, scratch._maskScratch]) if (held) held.width = held.height = 0; }
    return canvas;
  }

  /**
   * `composite` drawn in bands with a pause after each, so that a very large picture does not freeze the window. The picture
   * never holds half an edit: it is drawn again if the drawing changes meanwhile or a stroke is still being drawn. With a floating selection it is drawn whole.
   */
  async compositeInBands(pause = () => new Promise(resolve => setTimeout(resolve)), bandRows = 0) {
    for (let attempt = 0; ; attempt++) {
      if (this.selection) return this.composite();
      const { width, height } = this, target = this.captureEditTarget(), rows = Math.min(height, bandRows || Math.max(16, Math.floor(2 ** 22 / width))), canvas = createCanvas(width, height), out = context(canvas), band = createCanvas(width, rows), scratch = {};
      try {
        for (let top = 0; top < height; top += rows) {
          const part = { x: 0, y: top, width, height: Math.min(rows, height - top), scale: 1 };
          if (part.height !== band.height) band.height = part.height;
          this._renderApart(context(band), { part }, scratch);
          out.drawImage(band, 0, top);
          await pause();
        }
      } finally { band.width = band.height = 0; for (const held of [scratch._compositeScratch, scratch._maskScratch]) if (held) held.width = held.height = 0; }
      if (!this._transaction && this.matchesEditTarget(target)) return canvas;
      canvas.width = canvas.height = 0;
      if (attempt >= 3) throw new Error('The drawing kept changing while it was being saved. Try again.');
    }
  }

  /**
   * Render into a caller-owned display canvas without allocating an export snapshot. `region` limits the work to the
   * whole pixels that box touches and leaves the rest of the canvas as it is. `part` is what the canvas shows when that
   * is not the whole document: { x, y, width, height, scale } in canvas pixels, `scale` of them to a document pixel.
   * `layerPreview` draws more on one layer with its `paint`, inside its `box`: { left, top, right, bottom }, null when
   * that is not known. Outside an open edit, `locked` says that Alpha lock counts for it.
   * `drag` is a caller-owned object that keeps the surfaces of one `selectionDrag` from frame to frame. `count` renders
   * only that many of the lowest layers.
   * Without `exact` the result is only good to look at: what there is no memory for stays blank. With it this throws instead.
   * Returns the canvas pixels drawn as { x, y, width, height }, or null when the region is out of sight.
   */
  renderTo(ctx, { excluded = null, includeSelection = true, onlyActive = false, layerPreview = null, region = null, part = null, drag = null, count = this.layers.length, exact = false } = {}) {
    const surfaceFor = exact ? createCanvas : createDisplayCanvas;
    if (layerPreview && typeof layerPreview.paint !== 'function') throw new TypeError('A layer preview requires a paint callback.');
    const { x, y, width, height, scale } = part ?? { x: 0, y: 0, width: this.width, height: this.height, scale: 1 };
    let drawn = { x: 0, y: 0, width, height };
    if (region) {
      const box = this._pixelRect(region), reach = scale < 1 ? 1 : 0;
      // A reduced pixel is mixed from its neighbours, so a change shows one canvas pixel further out.
      const left = Math.max(0, Math.floor(box.x * scale) - reach - x), top = Math.max(0, Math.floor(box.y * scale) - reach - y);
      const right = Math.min(width, Math.ceil((box.x + box.width) * scale) + reach - x), bottom = Math.min(height, Math.ceil((box.y + box.height) * scale) + reach - y);
      if (!box.width || !box.height || right <= left || bottom <= top) return null;
      drawn = { x: left, y: top, width: right - left, height: bottom - top };
    }
    const limit = target => { if (region) { target.beginPath(); target.rect(drawn.x, drawn.y, drawn.width, drawn.height); target.clip(); } };
    // Makes a target take document coordinates.
    const place = target => target.setTransform(scale, 0, 0, scale, -x, -y);
    const still = part && drag ? this._stillSurfaces(drag, part, place) : null;
    const frameCanvas = part ? createDisplayCanvas : createFrameCanvas;
    // The graphics card keeps what it was sent until that changes, and is always sent a whole surface. So of a surface that
    // changes from frame to frame it gets the region as a surface of its own.
    const apart = region && !part && !drag && !ctx.getContextAttributes().willReadFrequently, { kept, still: inMemory } = this._transaction ?? {};
    const changes = surface => inMemory && surface === kept?.canvas || !frameCanvases.has(surface) && (surface === this._compositeScratch || surface === this._maskScratch);
    const toCard = !exact && !part && !ctx.getContextAttributes().willReadFrequently;
    const maskOf = layer => layer.mask && !this._isClear(layer.mask) ? layer.mask : null;
    const paintReduced = (target, surface, draw) => {
      place(target);
      if (scale === 1 || !skipsPixels(surface)) { draw(target); return; }
      const canvas = surfaceFor(drawn.width, drawn.height), reduced = context(canvas);
      reduced.setTransform(scale, 0, 0, scale, -x - drawn.x, -y - drawn.y); reduced.globalCompositeOperation = SMOOTH_REDUCTION; draw(reduced);
      target.resetTransform(); target.drawImage(canvas, drawn.x, drawn.y);
      canvas.width = canvas.height = 0;
    };
    // See `keepInside` for what can go wrong when nobody looks.
    const within = (canvas, draw) => { if (exact) keepInside(canvas, draw); else draw(); };
    const paintSurface = (target, surface) => {
      if (still) { target.resetTransform(); target.drawImage(still.shown(surface), 0, 0); }
      else if (apart && changes(surface)) {
        const piece = createDisplayCanvas(drawn.width, drawn.height);
        context(piece).drawImage(surface, -drawn.x, -drawn.y);
        target.resetTransform(); target.drawImage(piece, drawn.x, drawn.y);
        piece.width = piece.height = 0;
      }
      else paintReduced(target, surface, to => to.drawImage(surface, 0, 0));
    };
    const selectionOn = layer => includeSelection && this.selection?.layerId === layer.id ? this.selection : null;
    const previewOn = layer => layerPreview?.layerId === layer.id ? layerPreview : null;
    const lockedBase = layer => this._lockedBase(layer) ?? (layer.lockAlpha && previewOn(layer)?.locked ? layer.canvas : null);
    const temporary = layer => layer && (previewOn(layer) || selectionOn(layer) || lockedBase(layer));
    /**
     * A scratch surface for a layer. What is drawn on a layer comes out smoothed like on the layer itself only when both are
     * in main memory or both on the graphics card. Drawing the layer takes the scratch surface where the layer is, and it
     * stays there, so each layer with temporary content gets a new one. Other layers share a second one. A brush outline, the
     * kind of preview without a box, takes the surface to the graphics card, so that gets a new one too.
     * Where nothing is smoothed and the picture is shown from the graphics card, the scratch surface is on it as well: the
     * layer is there already, and putting a layer and its mask together in main memory would send all of it there again.
     */
    const scratchFor = layer => {
      const own = temporary(layer), name = own ? '_compositeScratch' : '_maskScratch', held = this[name], brushed = previewOn(layer)?.box === null, selection = selectionOn(layer);
      if (drag) return drag[own || !temporary(this._clipBase(layer)) ? 'scratch' : 'second'] ??= frameCanvas(width, height);
      const onCard = toCard && !previewOn(layer) && !lockedBase(layer) && (!selection || onWholePixels(selection.transform));
      if (held?.width === width && held.height === height && frameCanvases.has(held) === onCard && (!own || onCard || this._scratchLayer === layer.canvas && this._scratchBrushed === brushed)) return held;
      if (held) held.width = held.height = 0;
      if (own) { this._scratchLayer = layer.canvas; this._scratchBrushed = brushed; }
      return this[name] = onCard ? createFrameCanvas(width, height) : surfaceFor(width, height);
    };
    /** Draw a layer on an empty surface as it is now, with its mask applied. */
    const paintContent = (scratch, layer) => {
      const selection = selectionOn(layer), preview = previewOn(layer), lockBase = lockedBase(layer);
      scratch.resetTransform();
      // Clipping a rotated selection changes how its edges are smoothed, so temporary content is drawn whole. Where the
      // canvas holds part of the document, its sides clip the selection already, and a drag may clip it further.
      const wholly = preview || selection && !(part && drag);
      if (wholly) scratch.save();
      limit(scratch);
      scratch.globalAlpha = 1;
      scratch.globalCompositeOperation = 'source-over';
      scratch.clearRect(0, 0, width, height);
      paintSurface(scratch, layer.canvas);
      if (wholly) scratch.restore();
      if (selection) {
        const source = still ? still.lighter(selection, scale) : selection;
        paintReduced(scratch, source.canvas, to => paintSelection(to, source));
      }
      place(scratch);
      if (preview) preview.paint(scratch);
      if (wholly) { scratch.resetTransform(); limit(scratch); }
      if (lockBase) this._showLocked(scratch, lockBase, layer.canvas, preview, drawn, { x, y, scale }, paintReduced, exact);
      scratch.globalAlpha = 1; scratch.globalCompositeOperation = 'destination-out';
      if (maskOf(layer)) paintSurface(scratch, layer.mask);
    };
    ctx.save();
    try {
      ctx.resetTransform();
      limit(ctx);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      if (this.background !== null && !onlyActive) {
        ctx.fillStyle = this.background;
        ctx.fillRect(0, 0, width, height);
      }
      let first = 0;
      const moving = drag && count === this.layers.length ? this.layers.findIndex(layer => layer.id === this.selection?.layerId) : 0;
      if (moving > 1) {
        // What lies below the dragged selection is the same in every frame.
        if (!drag.below) this.renderTo((drag.below = frameCanvas(width, height)).getContext('2d'), { part, drag, count: moving });
        ctx.drawImage(drag.below, 0, 0); first = moving;
      }
      for (const layer of this.layers.slice(first, count)) {
        if (layer.id === excluded || (onlyActive && layer.id !== this.activeLayerId) || !this.layerShown(layer)) continue;
        ctx.globalAlpha = this.layerOpacity(layer);
        if (layer.adjustment) {
          let mask = null;
          if (maskOf(layer)) {
            const scratch = scratchFor(layer).getContext('2d');
            scratch.save();
            try {
              scratch.resetTransform(); scratch.clearRect(drawn.x,drawn.y,drawn.width,drawn.height);
              paintSurface(scratch, layer.mask);
              mask = scratch.getImageData(drawn.x,drawn.y,drawn.width,drawn.height).data;
            } finally { scratch.restore(); }
          }
          adjust(ctx,drawn,layer.adjustment,ctx.globalAlpha,mask);
          continue;
        }
        // A layer shown alone has nothing below it to blend with.
        ctx.globalCompositeOperation = onlyActive ? 'source-over' : blendOperation(layer.blend);
        const clipBase = onlyActive ? null : this._clipBase(layer);
        if (clipBase && !this.layerShown(clipBase)) continue;
        if (temporary(layer) || clipBase || maskOf(layer)) {
          // Rasterize temporary content within its layer before compositing.
          // Rotated edge coverage must be quantized before blending with lower layers,
          // even at opacity 1, exactly as it is when the selection is committed.
          const combined = scratchFor(layer), scratch = combined.getContext('2d');
          scratch.save();
          try {
            paintContent(scratch, layer);
            scratch.globalAlpha = 1;
            if (temporary(clipBase)) {
              // That layer lies below this one, so its scratch surface still has what was shown of it.
              scratch.resetTransform(); scratch.globalCompositeOperation = 'destination-in'; within(combined, () => scratch.drawImage(scratchFor(clipBase), 0, 0));
            } else if (clipBase) {
              scratch.globalCompositeOperation = 'destination-in'; within(combined, () => paintSurface(scratch, clipBase.canvas));
              scratch.globalCompositeOperation = 'destination-out';
              if (maskOf(clipBase)) paintSurface(scratch, clipBase.mask);
            }
          } finally { scratch.restore(); }
          ctx.resetTransform();
          if (apart) paintSurface(ctx, combined); else ctx.drawImage(combined, 0, 0);
        } else {
          paintSurface(ctx, layer.canvas);
        }
      }
    } finally { ctx.restore(); }
    return drawn;
  }
  /** Give the layer on `target` the transparency it has in `base`, the way `_applyAlphaLock` does when the open edit ends. */
  _showLocked(target, base, live, preview, drawn, { x, y, scale }, paintReduced, exact) {
    let area = drawn;
    // Kept pixels and a preview say where the layer differs from what it was.
    if (base.areas && (!preview || preview.box)) {
      const changed = base.areas.reduce(union, preview ? this._pixelRect(preview.box) : null), reach = scale < 1 ? 2 : 0;
      if (!changed) return;
      const left = Math.max(drawn.x, Math.floor(changed.x * scale) - reach - x), top = Math.max(drawn.y, Math.floor(changed.y * scale) - reach - y);
      area = { x: left, y: top, width: Math.min(drawn.x + drawn.width, Math.ceil((changed.x + changed.width) * scale) + reach - x) - left, height: Math.min(drawn.y + drawn.height, Math.ceil((changed.y + changed.height) * scale) + reach - y) - top };
    }
    const { x: left, y: top, width, height } = area;
    if (width < 1 || height < 1) return;
    if (scale === 1 && !exact && !preview && this._transaction.adds && !base.areas && !isLarge(this)) { keepAlphaOnCard(target, base, area, x, y, this._lockScratch(width, height)); return; }
    let before;
    if (scale === 1) before = readSurface(base, left + x, top + y, width, height).data;
    else {
      const { canvas } = target, old = (exact ? createCanvas : createDisplayCanvas)(canvas.width, canvas.height), ctx = context(old);
      if (base.picture) this._paintKept(ctx, base, live, area, { x, y, scale }, paintReduced, exact); else paintReduced(ctx, base, to => to.drawImage(base, 0, 0));
      before = ctx.getImageData(left, top, width, height).data; old.width = old.height = 0;
    }
    const image = target.getImageData(left, top, width, height);
    keepAlpha(before, image.data);
    target.putImageData(image, left, top);
  }
  /** The two surfaces for `keepAlphaOnCard`. The open edit keeps them, because making them takes longer than all that is drawn on them in a frame. */
  _lockScratch(width, height) {
    const held = this._transaction.lockScratch;
    if (held?.[0].canvas.width >= width && held[0].canvas.height >= height) return held;
    this._freeLockScratch();
    return this._transaction.lockScratch = [0, 1].map(() => createFrameCanvas(width, height).getContext('2d'));
  }
  _freeLockScratch() { for (const { canvas } of this._transaction.lockScratch ?? []) canvas.width = canvas.height = 0; }
  /** Draw what a layer looked like before a stroke: the old pixels around what is painted by now, and the layer itself elsewhere. */
  _paintKept(target, kept, live, drawn, { x, y, scale }, paintReduced, exact) {
    const painted = kept.areas.reduce(union, null), limit = (value, low, high) => Math.min(high, Math.max(low, value));
    // A reduced pixel is mixed from its neighbours, so the old pixels reach a little further than the paint.
    const edges = painted && [limit(Math.floor(painted.x * scale) - x - 2, drawn.x, drawn.x + drawn.width), limit(Math.floor(painted.y * scale) - y - 2, drawn.y, drawn.y + drawn.height),
      limit(Math.ceil((painted.x + painted.width) * scale) - x + 2, drawn.x, drawn.x + drawn.width), limit(Math.ceil((painted.y + painted.height) * scale) - y + 2, drawn.y, drawn.y + drawn.height)];
    const part = (inside, surface, left, top) => {
      target.save(); target.resetTransform(); target.beginPath(); target.rect(drawn.x, drawn.y, drawn.width, drawn.height);
      if (painted) { if (inside) target.beginPath(); target.rect(edges[0], edges[1], edges[2] - edges[0], edges[3] - edges[1]); }
      target.clip('evenodd');
      paintReduced(target, surface, to => to.drawImage(surface, left, top)); target.restore();
    };
    part(false, live, 0, 0);
    if (!painted || edges[0] >= edges[2] || edges[1] >= edges[3]) return;
    // Chromium reduces a picture in halves, so the old pixels start at a multiple of a power of two, where those of the layer do.
    const step = 512, reach = Math.ceil(4 / scale), low = edge => Math.max(0, Math.floor((edge / scale - reach) / step) * step), high = (edge, size) => Math.min(size, Math.ceil((edge / scale + reach) / step) * step);
    const box = { left: low(edges[0] + x), top: low(edges[1] + y), right: high(edges[2] + x, kept.width), bottom: high(edges[3] + y, kept.height) };
    const picture = kept.picture(box);
    if (exact) assertCanvasMemory(picture.canvas);
    part(true, picture.canvas, box.left, box.top); freeSurface(picture);
  }
  /** Each layer, and the dragged selection, brought to the size of the display once for the whole drag. */
  _stillSurfaces(drag, { width, height }, place) {
    if (drag.still) return drag.still;
    const copies = new Map(), made = (id, make) => copies.get(id) ?? copies.set(id, make()).get(id);
    return drag.still = {
      shown: surface => made(surface, () => {
        const canvas = createDisplayCanvas(width, height);
        place(context(canvas)); drawReduced(context(canvas), surface, surface.width, surface.height);
        return canvas;
      }),
      /** The selection with fewer source pixels, when the display is so small that most of them would be skipped. */
      lighter: (selection, shownScale) => {
        const { canvas, transform: [a, b, c, d] } = selection, size = Math.max(Math.hypot(a, b), Math.hypot(c, d)) * shownScale;
        if (size > .25) return selection;
        const factor = 2 ** Math.ceil(Math.log2(size)), w = Math.ceil(canvas.width * factor), h = Math.ceil(canvas.height * factor);
        const small = made(factor, () => { const result = createDisplayCanvas(w, h); drawReduced(context(result), canvas, w, h); return result; });
        return { canvas: small, transform: multiply(selection.transform, matrix([canvas.width / small.width, 0, 0, canvas.height / small.height, 0, 0])) };
      } };
  }

  _stampSelection() {
    if (!this.selection) return;
    const target = this.layers.find(layer => layer.id === this.selection.layerId);
    if (target) {
      const rest = target.canvas, whole = this._settled(rest, this.selection);
      if (whole && !whole.canvas) target.canvas = whole;
      else if (whole && whole.canvas !== rest) {
        // Its surface holds the pixels of the selection, which may still come back.
        target.canvas = wholeSurface(whole);
        for (const { near } of this._statesWith(whole)) near.set(whole, { to: target.canvas, rect: null, exact: true });
        this._rememberSettled(rest, this.selection, target.canvas, { twin: whole });
      }
      else {
        const area = whole ? whole.areas.reduce(union) : selectionReach(this.selection, this);
        // Select All lifts the original canvas itself. Its untouched remainder is blank.
        // Reuse that surface for a large transform when the selection still owns the original.
        const empty = !whole && area.width * area.height * 2 > rest.width * rest.height &&
          this._selectionSession?.settled.some(entry => entry.rest === rest && entry.divided && entry.canvas === entry.whole);
        const { canvas, old } = this._write(target, 'canvas', area, { keep: !empty, blank: empty });
        if (whole) {
          whole.cover(context(canvas));
          // The surface has its old pixels again. The states that have those apart keep them: a failure can still change the surface back.
          for (const { near } of this._statesWith(whole)) near.set(whole, { to: canvas, rect: null, exact: true });
        } else paintSelection(context(canvas), this.selection);
        if (old) this._rememberSettled(old, this.selection, canvas);
      }
    }
    this.selection = null;
  }

  assertCanvasSize(width, height) {
    return assertDocumentBudget(width, height, this._surfaces);
  }

  resizeCanvas(width, height, { offsetX = 0, offsetY = 0 } = {}) {
    const [nextWidth, nextHeight] = this.assertCanvasSize(width, height);
    if (!Number.isSafeInteger(offsetX) || !Number.isSafeInteger(offsetY)) {
      throw new RangeError('Canvas offsets must be finite safe integers.');
    }
    if (nextWidth === this.width && nextHeight === this.height && offsetX === 0 && offsetY === 0) return;
    this._edit('Resize canvas', () => this._replaceCanvasSurfaces(nextWidth, nextHeight, offsetX, offsetY));
  }
  _replaceCanvasSurfaces(nextWidth, nextHeight, offsetX = 0, offsetY = 0) {
    // Build the replacement surfaces before changing any document-owned state.
    // This also leaves an enclosing transaction intact if a surface fails to draw.
    const layers = this.layers.map(layer => {
      const canvas = createCanvas(nextWidth, nextHeight);
      const ctx = context(canvas);
      ctx.drawImage(layer.canvas, offsetX, offsetY);
      if (this.selection?.layerId === layer.id) {
        // Commit floating pixels within the old canvas boundary, then translate
        // them with their layer, just as stamping before resizing would do.
        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, offsetY, this.width, this.height);
        ctx.clip();
        paintSelection(ctx, this.selection, offsetX, offsetY);
        ctx.restore();
      }
      let mask = null;
      if (layer.mask) { mask = createCanvas(nextWidth, nextHeight); context(mask).drawImage(layer.mask, offsetX, offsetY); }
      this._transaction.remapped = true;
      return remapLines({ ...layer, canvas, mask },{ dx:offsetX, dy:offsetY });
    });
    this.layers = layers;
    this.selection = null;
    this.width = nextWidth;
    this.height = nextHeight;
    if (offsetX || offsetY) this._moved();
    this._compositeScratch = this._maskScratch = null;
  }

  /** `smooth: false` scales the document with hard pixel edges. */
  resize(width, height, { scale = false, skewX = 0, skewY = 0, target = 'selection-or-document', smooth = true, draw } = {}) {
    const [baseWidth, baseHeight] = dimensions(width, height);
    if (![skewX, skewY].every(value => Number.isFinite(Number(value)) && Math.abs(Number(value)) < 89)) {
      throw new RangeError('Skew angles must be between -89 and 89 degrees.');
    }
    if (!scale && Number(skewX) === 0 && Number(skewY) === 0 && (!this.selection || target === 'document')) {
      return this.resizeCanvas(baseWidth, baseHeight);
    }
    const sx = Math.tan(Number(skewX) * Math.PI / 180);
    const sy = Math.tan(Number(skewY) * Math.PI / 180);
    const determinant = 1 - sx * sy;
    if (Math.abs(determinant) < 1e-8) throw new RangeError('This combination of skew angles collapses the image to a line.');
    const [nextWidth, nextHeight] = dimensions(Math.ceil(baseWidth + Math.abs(sx) * baseHeight), Math.ceil(baseHeight + Math.abs(sy) * baseWidth));
    if (this.selection && target !== 'document') {
      const source = this.selection, frame = selectionGeometry(source), [a, b, c, d, e, f] = source.transform;
      const basis = matrix([a*source.canvas.width/frame.frameWidth, b*source.canvas.width/frame.frameWidth,
        c*source.canvas.height/frame.frameHeight, d*source.canvas.height/frame.frameHeight, e, f]);
      const skew = matrix([1, sy, sx, 1, sx < 0 ? -sx*baseHeight : 0, sy < 0 ? -sy*baseWidth : 0]);
      const transform = multiply(basis, multiply(skew, scale ?
        matrix([baseWidth/source.canvas.width, 0, 0, baseHeight/source.canvas.height, 0, 0]) : translation(0, 0)));
      if (scale) { this._setSelectionTransform(transform, 'Resize selection'); return; }
      // Unscaled boundary changes deliberately crop or pad source pixels. Geometry gestures never do.
      this._validateSelectionTransform({ canvas: { width: baseWidth, height: baseHeight }, transform });
      this._edit('Resize selection bounds', () => {
        const canvas = createCanvas(baseWidth, baseHeight), ctx = context(canvas);
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
        ctx.drawImage(source.canvas, 0, 0, frame.frameWidth, frame.frameHeight);
        const mask = new Uint8Array(baseWidth*baseHeight);
        for (let y = 0; y < baseHeight; y++) for (let x = 0; x < baseWidth; x++) {
          const px = Math.floor((x+.5)*source.canvas.width/frame.frameWidth), py = Math.floor((y+.5)*source.canvas.height/frame.frameHeight);
          if (px < source.canvas.width && py < source.canvas.height) mask[y*baseWidth+x] = source.mask?.[py*source.canvas.width+px] ?? 1;
        }
        this.selection = makeSelection({ canvas, mask, layerId: source.layerId, transform, outlined: source.outlined });
      }, { selection: true });
      return;
    }
    assertDocumentBudget(nextWidth, nextHeight, this._surfaces);
    return this._redrawAll('Resize', { kind: 'resize', width: nextWidth, height: nextHeight, baseWidth, baseHeight, scale, smooth: Boolean(smooth), sx, sy }, { draw });
  }
  crop() {
    if (!this.selection) return;
    const { x, y, width, height } = this.getSelectionGeometry().bounds;
    assertDocumentBudget(width, height, this._surfaces);
    // Accept placement first. Crop has its own undo entry and keeps other layers unrotated.
    this._edit('Crop', () => {
      this._transaction.remapped = true;
      const layers = this.layers.map(layer => remapLines(remapLayer(layer, source => {
        const canvas = createCanvas(width, height);
        context(canvas).drawImage(source, -x, -y);
        return canvas;
      }),{ dx:-x, dy:-y }));
      this.layers = layers;
      this.width = width;
      this.height = height;
      this._moved();
    });
  }
  /**
   * Make an edit that draws `surfaces` again as `job` says, see redraw.js. `apply(next)` makes the change, with `next(surface)`
   * for the new one, or `next(surface, shown)` when `surfaces` has `shown` with the same pixels in its place. `draw(job, surfaces)` can draw them elsewhere: it returns null to leave it to this method, or a promise.
   * This method then returns a promise too, for true once the edit is made, or for false when `draw` gave nothing to make it
   * with. The edit fails when the drawing has changed by then.
   */
  _redraw(label, job, surfaces, apply, { draw, ...options } = {}) {
    const finish = drawn => this._edit(label, () => apply((surface, shown = surface) => {
      const { canvas, differs } = drawn ? drawn[surfaces.indexOf(shown)] : { canvas: redrawSurface(job, surface, createCanvas) };
      if (differs !== undefined) this._noteChange(surface, canvas, differs);
      return canvas;
    }), options);
    const drawing = draw?.(job, surfaces);
    if (!drawing) { finish(); return undefined; }
    const target = this.captureEditTarget();
    return drawing.then(drawn => {
      if (!drawn) return false;
      if (!this.matchesEditTarget(target)) throw new Error(`${label} canceled because the drawing changed.`);
      finish(drawn);
      return true;
    });
  }
  /** Draw the whole document again, with all its layers and masks. */
  _redrawAll(label, job, { draw, resolution = this.resolution } = {}) {
    // What is drawn elsewhere can still be canceled, so a floating selection stays until that is done, and its layer is drawn with
    // the selection put down on it. The edit then puts it down.
    const under = draw && this.layers.find(layer => layer.id === this.selection?.layerId), stamped = under && this._stampedLayer(under);
    const shown = layer => layer.id === under?.id ? stamped : layer.canvas;
    return this._redraw(label, job, this.layers.flatMap(layer => [shown(layer), layer.mask]).filter(Boolean), next => {
      this._transaction.remapped = true;
      this.layers = this.layers.map(layer => remapLines(remapLayer(layer, surface => next(surface, surface === layer.canvas ? shown(layer) : surface)),job,this));
      this.width = job.width; this.height = job.height; this.resolution = resolution; this._moved();
    }, { draw });
  }
  rotate(degrees, { draw } = {}) {
    if (!Number.isFinite(Number(degrees))) throw new TypeError('Rotation must be a finite angle.');
    const angle = ((Number(degrees) % 360) + 360) % 360;
    if (!angle) return;
    const radians = angle * Math.PI / 180;
    if (this.selection) {
      const transform = multiply(around(this.getSelectionGeometry().center, rotation(radians)), this.selection.transform);
      this._setSelectionTransform(transform, 'Rotate selection');
      return;
    }
    const rotatedDimensions = source => dimensions(
      Math.ceil(source.width * Math.abs(Math.cos(radians)) + source.height * Math.abs(Math.sin(radians)) - 1e-8),
      Math.ceil(source.width * Math.abs(Math.sin(radians)) + source.height * Math.abs(Math.cos(radians)) - 1e-8));
    const [width, height] = rotatedDimensions(this.layers[0].canvas);
    assertDocumentBudget(width, height, this._surfaces);
    const { xDpi, yDpi } = this.resolution, sideways = angle === 90 || angle === 270;
    return this._redrawAll('Rotate', { kind: 'rotate', width, height, angle }, { draw, resolution: sideways ? normalizeResolution({ xDpi: yDpi, yDpi: xDpi }) : this.resolution });
  }
  flip(horizontal = true, { draw } = {}) {
    if (this.selection) {
      const source = this.selection;
      const reflection = around([source.canvas.width/2, source.canvas.height/2], matrix([horizontal ? -1 : 1, 0, 0, horizontal ? 1 : -1, 0, 0]));
      this._setSelectionTransform(multiply(source.transform, reflection), 'Flip selection');
      return;
    }
    return this._redrawAll('Flip', { kind: 'flip', width: this.width, height: this.height, horizontal: Boolean(horizontal) }, { draw });
  }
  clear() {
    if (this.selection) { this.deleteSelection(); return; }
    this._edit('Clear', () => {
      context(this._writable(this.activeLayer, 'canvas', null, { keep: false })).clearRect(0, 0, this.width, this.height);
    });
  }

  applyLayerMask(target, mask, matte) {
    if (!this.matchesEditTarget(target) || this.selection || this._transaction) {
      throw new Error('Background removal canceled because the drawing changed.');
    }
    const canvas = maskedCanvas(this.activeLayer.canvas, mask, matte);
    this._edit('Remove background', () => { this.activeLayer.canvas = canvas; });
  }

  /** Whether this document, with its current layers, may be resized to the given size. */
  fitsSize(width, height) {
    try { assertDocumentBudget(width, height, this._surfaces); return true; } catch { return false; }
  }
  /** Replaces every layer with a rendering of it at a new document size, as one undo step. `canvases` follow layer order. Masks are scaled smoothly. */
  resizeWithLayers(target, width, height, canvases, label = 'Resize') {
    if (!this.matchesEditTarget(target) || this.selection || this._transaction) throw new Error(`${label} canceled because the drawing changed.`);
    const [nextWidth, nextHeight] = dimensions(width, height);
    if (!Array.isArray(canvases) || canvases.length !== this.layers.length ||
        canvases.some(canvas => canvas?.width !== nextWidth || canvas?.height !== nextHeight)) throw new RangeError('Every layer needs one canvas at the new size.');
    assertDocumentBudget(nextWidth, nextHeight, this._surfaces);
    this._edit(label, () => {
      this.layers = this.layers.map((layer, index) => {
        let mask = null;
        if (layer.mask) { mask = createCanvas(nextWidth, nextHeight); context(mask).drawImage(layer.mask, 0, 0, nextWidth, nextHeight); }
        this._transaction.remapped = true;
        return remapLines({ ...layer, canvas: copyPicture(canvases[index]), mask },{ kind:'resize',scale:true,baseWidth:nextWidth,baseHeight:nextHeight },this);
      });
      this.width = nextWidth; this.height = nextHeight; this._moved();
    });
  }

  activeLayerImage() { return this._layerImage(this.activeLayer); }
  _layerImage(layer) {
    const canvas = copy(layer.canvas);
    if (this.selection?.layerId === layer.id) paintSelection(context(canvas), this.selection);
    return canvas;
  }
  /** Which pixels of the document, or of a part of it, the floating selection covers, as one byte each. */
  selectionMask({ x: left, y: top, width, height } = { x: 0, y: 0, width: this.width, height: this.height }) {
    if (!this.selection) throw new Error('Select the area to change first.');
    const { canvas, mask: own, transform } = this.selection, mask = new Uint8Array(width * height);
    if (onWholePixels(transform)) {
      // An unturned selection on whole pixels covers the document in rows.
      const e = transform[4] - left, f = transform[5] - top, from = Math.max(0, e), to = Math.min(width, e + canvas.width);
      for (let y = Math.max(0, f); from < to && y < Math.min(height, f + canvas.height); y++) {
        const row = (y - f) * canvas.width - e;
        if (own) mask.set(own.subarray(row + from, row + to), y * width + from);
        else mask.fill(1, y * width + from, y * width + to);
      }
      return mask;
    }
    const inv = inverse(transform);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (ownsDocumentPoint(this.selection, left + x + .5, top + y + .5, inv)) mask[y * width + x] = 1;
    return mask;
  }
  generatedLayer(target, image, { selectionOnly = false } = {}) {
    if (!this.matchesEditTarget(target) || this._transaction) throw new Error('The drawing changed while AI was working.');
    const canvas = createCanvas(this.width, this.height), ctx = context(canvas);
    ctx.drawImage(image, 0, 0, this.width, this.height); assertPicture(image);
    if (selectionOnly) {
      const mask = this.selectionMask(), original = context(this.activeLayerImage()).getImageData(0, 0, this.width, this.height);
      const generated = ctx.getImageData(0, 0, this.width, this.height);
      // The document, not model output or resized masks, defines pixel ownership.
      for (let i = 0; i < mask.length; i++) if (!mask[i]) generated.data.set(original.data.subarray(i * 4, i * 4 + 4), i * 4);
      ctx.putImageData(generated, 0, 0);
    }
    return canvas;
  }
  applyGeneratedLayer(target, canvas, label = 'AI edit') {
    if (!this.matchesEditTarget(target) || this._transaction) throw new Error('The drawing changed while AI was working.');
    if (canvas.width !== this.width || canvas.height !== this.height) throw new Error('The generated layer does not match the drawing.');
    const owned = copyPicture(canvas);
    this._edit(label, () => { this.activeLayer.canvas = owned; this.selection = null; }, { selection: true, finishSelection: true });
  }
  insertGeneratedImage(target, image, name) {
    if (!this.matchesEditTarget(target) || this._transaction) throw new Error('The drawing changed while AI was working.');
    assertDocumentBudget(this.width, this.height, this._surfaces + 1);
    const canvas = createCanvas(this.width, this.height), ctx = context(canvas);
    const scale = Math.min(1, this.width / image.width, this.height / image.height);
    const width = Math.max(1, Math.round(image.width * scale)), height = Math.max(1, Math.round(image.height * scale));
    ctx.drawImage(image, Math.floor((this.width - width) / 2), Math.floor((this.height - height) / 2), width, height); assertPicture(image);
    this._edit(name, () => {
      this._stampSelection();
      const layer = { id: id(), name, visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: false, tag: null, group: this.activeLayer?.group ?? null, mask: null, canvas };
      this.layers.splice(this.layers.findIndex(item => item.id === this.activeLayerId) + 1, 0, layer);
      this.activeLayerId = layer.id;
    });
  }

  invertColors({ draw } = {}) {
    const selected = this.selection, { canvas } = selected ?? this.activeLayer;
    return this._redraw('Invert colors', { kind: 'invert', width: canvas.width, height: canvas.height }, [canvas], next => {
      if (selected) this.selection = makeSelection({ ...selected, canvas: next(canvas) }); else this.activeLayer.canvas = next(this.activeLayer.canvas);
    }, { draw, selection: Boolean(selected), paint: !selected });
  }
  /** The pixels an edit would change: the selection when there is one, otherwise the active layer. */
  editableImage() {
    const canvas = this.selection?.canvas ?? this.activeLayer.canvas;
    return context(canvas).getImageData(0, 0, canvas.width, canvas.height);
  }
  /** Change the pixels of the selection, or of the active layer when nothing is selected. `callback` edits an ImageData in place. */
  editPixels(label, callback) {
    if (typeof callback !== 'function') throw new TypeError('A pixel edit requires a callback.');
    const selectionTarget = Boolean(this.selection);
    this._edit(label, () => {
      const selected = this.selection;
      const image = this.editableImage();
      callback(image);
      const edited = selected ? createCanvas(image.width, image.height) : this._writable(this.activeLayer, 'canvas', null, { keep: false });
      context(edited).putImageData(image, 0, 0);
      if (selected) this.selection = makeSelection({ ...selected, canvas: edited });
    }, { selection: selectionTarget, paint: !selectionTarget });
  }

  /** The active layer's pixels as they are once the floating selection is put down. */
  _stampedLayer(layer = this.activeLayer) {
    const { canvas } = layer;
    if (!this.selection) return canvas;
    const settled = this._settled(canvas, this.selection);
    return settled ? settled.canvas ? wholeSurface(settled) : settled : this._layerImage(layer);
  }
  /**
   * Give a layer a surface made ahead of the open edit, which differs from the pixels of the layer only inside `rect`. `exact` says that the
   * edit changes something in there, and `pixels` are the old ones inside it. Code outside the engine may hold the layer's own surface, which then stays and takes the pixels.
   */
  _replaceSurface(layer, next, rect, { exact = false, pixels, key = 'canvas' } = {}) {
    if (this._transaction.outside) {
      const { x, y, width, height } = rect, ctx = context(this._writable(layer, key, rect, { exact, pixels }));
      ctx.save();
      try { resetState(ctx); ctx.clearRect(x, y, width, height); ctx.drawImage(next, x, y, width, height, x, y, width, height); } finally { ctx.restore(); }
      return;
    }
    const current = layer[key], states = this._heldStates(), later = states.map(state => [...state.near].filter(([, known]) => known.to === current)), painted = this._maskBoxes.get(current);
    layer[key] = next;
    if (painted !== undefined) this._maskBoxes.set(next, union(painted, rect));
    for (const [index, state] of states.entries()) {
      for (const [surface, known] of later[index]) state.near.set(surface, { to: next, rect: union(known.rect, rect), exact: false });
      if (refersTo(state, current)) state.near.set(current, { to: next, rect, exact, pixels });
    }
  }
  /**
   * Steps that draw on a copy of `source`, inside `box`, so that the document stays as it is until they are done. `paint` draws on the context it
   * gets and is called for each part of the box. `lock` keeps the transparency. Returns { next, changed, pixels }: the copy, the area in which it differs,
   * null when it does not, and the old pixels of that area for the history, unless it is all of the picture.
   */
  *_drawAhead(source, box, paint, { lock = false } = {}) {
    const next = createDisplayCanvas(source.width, source.height), ctx = context(next);
    yield* copyInto(ctx, source);
    for (const [top, rows] of bands(box.width, box.height)) {
      const { x, width } = box, y = box.y + top;
      paint(ctx, { x, y, width, height: rows });
      if (lock) { const image = ctx.getImageData(x, y, width, rows); keepAlpha(readSurface(source, x, y, width, rows).data, image.data); ctx.putImageData(image, x, y); }
      drawNow(next);
      yield;
    }
    assertCanvasMemory(next);
    const changed = yield* differingSteps(source, next, box);
    if (!changed || changed.width === source.width && changed.height === source.height) return { next, changed };
    const { x, width, height } = changed, pixels = new ImageData(width, height);
    for (const [top, rows] of bands(width, height)) { pixels.data.set(readSurface(source, x, changed.y + top, width, rows).data, top * width * 4); yield; }
    return { next, changed, pixels };
  }
  /**
   * Steps that set the pixels of a region of the active layer to one color, as RGBA bytes, in one edit. A floating selection is put down first.
   * The document changes in the last step.
   */
  *recolorSteps(label, { region, bounds }, color) {
    const source = this._stampedLayer(), { width, height } = source;
    if (!bounds || !wouldChange(context(source), region, bounds, color)) { this.deselect(); return; }
    const next = copy(source);
    yield;
    yield* paintRegion(context(next), region, bounds, color);
    // History keeps the old pixels of the box that changed. Where that is most of the picture, the old surface itself costs less than a copy of it.
    const rect = bounds.width * bounds.height * 2 > width * height ? { x: 0, y: 0, width, height } : bounds;
    this._edit(label, () => { this._stampSelection(); this._replaceSurface(this.activeLayer, next, rect, { exact: true }); }, { paint: true });
  }

  /**
   * Steps that draw on all of the active layer in one edit. `paint` draws on a context that holds the layer, and is called for
   * each part of it. A floating selection is put down first. Alpha lock is as for any paint edit. The document changes in the last step.
   */
  *coverSteps(label, paint) {
    const layer = this.activeLayer, { width, height } = this, source = this._stampedLayer(), next = createCanvas(width, height), ctx = context(next);
    yield;
    let changed = null;
    for (const [top, rows] of bands(width, height)) {
      const band = { x: 0, y: top, width, height: rows };
      ctx.save();
      ctx.beginPath(); ctx.rect(0, top, width, rows); ctx.clip();
      ctx.drawImage(source, 0, 0); paint(ctx);
      ctx.restore();
      if (layer.lockAlpha) {
        const image = ctx.getImageData(0, top, width, rows);
        keepAlpha(readSurface(source, 0, top, width, rows).data, image.data);
        ctx.putImageData(image, 0, top);
      }
      changed = union(changed, differingRect(source, next, band));
      yield;
    }
    if (!changed) { this.deselect(); return; }
    this._edit(label, () => { this._stampSelection(); this._replaceSurface(this.activeLayer, next, changed, { exact: true }); });
  }

  setEditableLayer(kind, input) {
    const lines = kind === 'paths';
    if (!lines && kind !== 'adjustment') throw new Error('Unknown layer type.');
    const value = lines ? readPaths(input) : adjustmentSettings(input);
    if (JSON.stringify(value) === JSON.stringify(this.activeLayer[kind])) return;
    const name = lines ? 'Vector lines' : 'Adjustment';
    this._edit(name, () => {
      this._stampSelection();
      const layer = this.activeLayer[kind] ? this.activeLayer : this.addLayer(name);
      layer[kind] = value;
      if (lines) {
        layer.canvas = createCanvas(this.width,this.height);
        drawPaths(context(layer.canvas),value);
      }
    });
  }
  rasterizeLines() {
    if (this.activeLayer.paths) this._edit('Rasterize vector lines', () => { delete this.activeLayer.paths; });
  }
  addLayer(name) {
    if (this.layers.length >= MAX_LAYERS) throw new RangeError('A document supports up to 64 layers.');
    assertDocumentBudget(this.width, this.height, this._surfaces + 1);
    return this._edit('Add layer', () => {
      this._stampSelection();
      const layer = { id: id(), name: name ?? `Layer ${this.layers.length + 1}`, visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: false, tag: null, group: this.activeLayer?.group ?? null, mask: null, canvas: createCanvas(this.width, this.height) };
      this.layers.splice(this.layers.findIndex(item => item.id === this.activeLayerId) + 1, 0, layer);
      this.activeLayerId = layer.id;
      return layer;
    });
  }
  deleteLayer(layerId = this.activeLayerId) {
    const index = this.layers.findIndex(layer => layer.id === layerId);
    if (index < 0) return;
    this._edit('Delete layer', () => {
      this._stampSelection();
      if (this.layers.length === 1) { delete this.layers[0].adjustment; delete this.layers[0].paths; this._transaction.remapped = true; context(this._writable(this.layers[0], 'canvas', null, { keep: false })).clearRect(0, 0, this.width, this.height); this.layers[0].mask = null; }
      else {
        this.layers.splice(index, 1);
        if (this.activeLayerId === layerId) this.activeLayerId = this.layers[Math.min(index, this.layers.length - 1)].id;
        this._pruneGroups();
      }
    });
  }
  /**
   * A delayed filter must still refer to the same drawing, selection and layer. `changed` is the area in which `image` differs
   * from the pixels it was made of, null when it does not, and undefined when nobody looked. `pixels` are those it was made of
   * inside that area, when they have been read. `made` is a canvas from `createCanvas` with `image` on it, which then belongs
   * to the document.
   */
  applyEffect(target, label, image, asCopy = false, { changed, pixels, made } = {}) {
    if (!this.matchesEditTarget(target) || this._transaction || this.maskEditing || !this.layerShown(this.activeLayer))
      throw new Error('The drawing changed. Reopen the filter to update its preview.');
    const canvas = this.selection?.canvas ?? this.activeLayer.canvas;
    if (!(image instanceof ImageData) || image.width !== canvas.width || image.height !== canvas.height)
      throw new Error('The filter returned an unexpected image size.');
    if (asCopy) {
      if (this.selection) throw new Error('Finish the selection before making a layer copy.');
      return this._duplicateLayer(this.activeLayerId, label, image);
    }
    const selected = this.selection;
    this._edit(label, () => {
      if (selected) {
        const edited = createCanvas(canvas.width, canvas.height);
        context(edited).putImageData(image, 0, 0);
        this.selection = makeSelection({ ...selected, canvas: edited });
        return;
      }
      if (changed === null) return;
      // A new surface that takes the whole image is quicker than a copy of the old one that takes most of it.
      const part = changed && changed.width * changed.height * 2 <= canvas.width * canvas.height ? changed : null;
      const edited = this._writable(this.activeLayer, 'canvas', part ?? changed, { keep: Boolean(part), exact: Boolean(changed), pixels, made });
      if (edited === made) return;
      if (part) context(edited).putImageData(image, 0, 0, part.x, part.y, part.width, part.height); else context(edited).putImageData(image, 0, 0);
    }, { selection: Boolean(selected), paint: !selected });
  }
  /**
   * Add a layer above the active one, as one edit. The active layer keeps its pixels and settings. Its mask and clipping also apply to the new layer, so nothing shows that they hide. `target` is what `captureEditTarget` gave
   * when the filter opened. With `hideOriginal` the active layer is hidden in the same edit. `source` is the pixels of the layer: an ImageData, or a canvas from `createCanvas` that then belongs to the document.
   */
  addLayerFromImage(target, label, source, { hideOriginal = false } = {}) {
    if (!this.matchesEditTarget(target) || this._transaction || this.maskEditing || !this.layerShown(this.activeLayer))
      throw new Error('The drawing changed. Reopen the filter to update its preview.');
    if (this.selection) throw new Error('Finish the selection before adding a layer.');
    if (!(source instanceof ImageData || typeof source?.getContext === 'function') || source.width !== this.width || source.height !== this.height)
      throw new Error('The filter returned an unexpected image size.');
    if (this.layers.length >= MAX_LAYERS) throw new RangeError('A document supports up to 64 layers.');
    assertDocumentBudget(this.width, this.height, this._surfaces + (this.activeLayer.mask ? 2 : 1));
    return this._edit(label, () => {
      const below = this.activeLayer, canvas = source instanceof ImageData ? createCanvas(this.width, this.height) : source;
      if (source instanceof ImageData) context(canvas).putImageData(source, 0, 0);
      const layer = { id: id(), name: `${below.name} (${label})`, visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: below.clip, tag: null, group: below.group ?? null, mask: below.mask ? copy(below.mask) : null, canvas };
      if (hideOriginal) below.visible = false;
      this.layers.splice(this.layers.findIndex(item => item.id === this.activeLayerId) + 1, 0, layer);
      this.activeLayerId = layer.id;
      return layer;
    });
  }
  duplicateLayer(layerId = this.activeLayerId) {
    return this._duplicateLayer(layerId, 'Duplicate layer');
  }
  _duplicateLayer(layerId, label, image) {
    const index = this.layers.findIndex(layer => layer.id === layerId);
    if (index < 0) return;
    if (this.layers.length >= MAX_LAYERS) throw new RangeError('A document supports up to 64 layers.');
    assertDocumentBudget(this.width, this.height, this._surfaces + (this.layers[index].mask ? 2 : 1));
    return this._edit(label, () => {
      this._stampSelection();
      const original = this.layers[index];
      const layer = { ...original, id: id(), name: image ? `${original.name} (${label})` : `${original.name} copy`, canvas: copy(original.canvas), mask: original.mask ? copy(original.mask) : null };
      if (image) {
        delete layer.adjustment; delete layer.paths;
        context(layer.canvas).putImageData(image, 0, 0);
        original.visible = false;
      }
      this.layers.splice(index + 1, 0, layer);
      this.activeLayerId = layer.id;
      return layer;
    });
  }
  mergeDown(layerId = this.activeLayerId) {
    const index = this.layers.findIndex(layer => layer.id === layerId);
    if (index <= 0) return;
    this._edit('Merge layers', () => {
      this._stampSelection();
      const below = this.layers[index - 1];
      const above = this.layers[index];
      if (above.adjustment || below.adjustment) throw new Error('Export the picture to flatten adjustment layers.');
      delete below.paths;
      const canvas = createCanvas(this.width, this.height);
      const ctx = context(canvas);
      // Masks are baked into the merged pixels.
      for (const layer of [below, above]) { layer.canvas = shownCanvas(layer); layer.mask = null; }
      if (above.clip && !below.clip) {
        // Merging a clipped layer into its base keeps only what the clip showed.
        const clipped = copy(above.canvas), clippedContext = context(clipped);
        clippedContext.globalCompositeOperation = 'destination-in'; keepInside(clipped, () => clippedContext.drawImage(below.canvas, 0, 0));
        above.canvas = clipped;
      }
      for (const layer of [below, above]) if (layer.visible) {
        ctx.globalAlpha = layer.opacity;
        ctx.globalCompositeOperation = layer === above ? blendOperation(above.blend) : 'source-over';
        ctx.drawImage(layer.canvas, 0, 0);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      below.canvas = canvas;
      below.opacity = 1;
      below.visible = below.visible || above.visible;
      this.layers.splice(index, 1);
      this.activeLayerId = below.id;
      this._pruneGroups();
    });
  }
  /**
   * Move a layer up (positive) or down one place at a time. A step that would cross the edge of a group
   * moves the layer into or out of that group instead, so groups stay together.
   */
  moveLayer(layerId, delta) {
    const start = this.layers.findIndex(layer => layer.id === layerId);
    if (start < 0 || !Number.isFinite(delta) || !Math.round(delta)) return;
    const direction = Math.sign(delta), steps = Math.abs(Math.round(delta));
    const plan = this.layers.map(layer => ({ layer, group: layer.group }));
    let index = start, moved = false;
    for (let step = 0; step < steps; step++) {
      const next = plan[index + direction], item = plan[index];
      if (item.group !== null) {
        // At the edge of its group a layer leaves the group and stays where it is.
        if (!next || next.group !== item.group) item.group = null;
        else { plan[index] = next; plan[index + direction] = item; index += direction; }
      } else if (!next) break;
      else if (next.group !== null) item.group = next.group;
      else { plan[index] = next; plan[index + direction] = item; index += direction; }
      moved = true;
    }
    if (!moved) return;
    this._edit('Reorder layer', () => {
      for (const item of plan) item.layer.group = item.group;
      this.layers = plan.map(item => item.layer);
      this._pruneGroups();
    });
  }
  /**
   * Move a layer to sit directly above the layer `aboveId`, or to the bottom when `aboveId` is null.
   * `group` asks for a group. It is honored only beside a layer of that group, and a layer placed
   * between two layers of one group joins it, so groups stay together.
   */
  placeLayer(layerId, aboveId = null, group = null) {
    const layer = this.layers.find(item => item.id === layerId);
    if (!layer || aboveId === layerId) return;
    const rest = this.layers.filter(item => item !== layer);
    const index = aboveId === null ? 0 : rest.findIndex(item => item.id === aboveId) + 1;
    if (aboveId !== null && !index) return;
    const below = rest[index - 1], above = rest[index];
    if (below && above && below.group !== null && below.group === above.group) group = below.group;
    else if (group !== null && below?.group !== group && above?.group !== group) group = null;
    if (this.layers.indexOf(layer) === index && layer.group === group) return;
    this._edit('Reorder layer', () => {
      layer.group = group;
      rest.splice(index, 0, layer);
      this.layers = rest;
      this._pruneGroups();
    });
  }
  _pruneGroups() { this.groups = this.groups.filter(group => this.layers.some(layer => layer.group === group.id)); }
  group(groupId) { return this.groups.find(group => group.id === groupId) ?? null; }
  /** Whether a layer is drawn: it and its group are both visible. */
  layerShown(layer) { return layer.visible && (layer.group === null || this.group(layer.group)?.visible !== false); }
  /** A layer's opacity multiplied by its group's. */
  layerOpacity(layer) { return layer.opacity * (layer.group === null ? 1 : this.group(layer.group)?.opacity ?? 1); }
  /** Put a layer that is not in a group into a new group of its own. Returns the group, or null. */
  groupLayer(layerId = this.activeLayerId, name) {
    const layer = this.layers.find(item => item.id === layerId);
    if (!layer || layer.group !== null) return null;
    return this._edit('Group layer', () => {
      const group = { id: id(), name: typeof name === 'string' && name ? name : `Group ${this.groups.length + 1}`, visible: true, opacity: 1, tag: null };
      this.groups.push(group); layer.group = group.id;
      return group;
    });
  }
  /** Take every layer out of a group and remove the group. The layers keep their own settings. */
  ungroup(groupId) {
    if (!this.group(groupId)) return false;
    this._edit('Ungroup', () => {
      for (const layer of this.layers) if (layer.group === groupId) layer.group = null;
      this._pruneGroups();
    });
    return true;
  }
  setGroup(groupId, changes) {
    const group = this.group(groupId);
    const tag = changes.tag === null || validTag(changes.tag) ? changes.tag : undefined;
    if (!group || (typeof changes.name !== 'string' && typeof changes.visible !== 'boolean' && !Number.isFinite(changes.opacity) && tag === undefined)) return;
    this._edit('Group properties', () => {
      if (tag !== undefined) group.tag = tag;
      if (typeof changes.name === 'string') group.name = changes.name;
      if (typeof changes.visible === 'boolean') group.visible = changes.visible;
      if (Number.isFinite(changes.opacity)) group.opacity = Math.max(0, Math.min(1, changes.opacity));
    });
  }
  setLayer(layerId, changes) {
    const layer = this.layers.find(item => item.id === layerId);
    if (!layer) return;
    if (layer.adjustment && (changes.clip || changes.lockAlpha || changes.blend && changes.blend !== 'normal'))
      throw new Error('Adjustment layers support opacity and masks.');
    const blend = BLEND_MODES.some(([id]) => id === changes.blend) ? changes.blend : null;
    const flags = ['lockAlpha', 'clip'].filter(key => typeof changes[key] === 'boolean');
    const tag = changes.tag === null || validTag(changes.tag) ? changes.tag : undefined;
    if (typeof changes.name !== 'string' && typeof changes.visible !== 'boolean' && !Number.isFinite(changes.opacity) && !blend && !flags.length && tag === undefined) return;
    this._edit('Layer properties', () => {
      if (tag !== undefined) layer.tag = tag;
      if (typeof changes.name === 'string') layer.name = changes.name;
      if (typeof changes.visible === 'boolean') layer.visible = changes.visible;
      if (Number.isFinite(changes.opacity)) layer.opacity = Math.max(0, Math.min(1, changes.opacity));
      if (blend) layer.blend = blend;
      for (const key of flags) layer[key] = changes[key];
    });
  }
  /**
   * Give a layer a mask. Painted parts of a mask hide the layer. The mask starts empty, or with
   * `fromSelection` it hides everything outside the current selection, or with `hide` it hides the whole layer.
   */
  addLayerMask(layerId = this.activeLayerId, { fromSelection = false, hide = false } = {}) {
    const layer = this.layers.find(item => item.id === layerId);
    if (!layer || layer.mask) return false;
    assertDocumentBudget(this.width, this.height, this._surfaces + 1);
    // The selection is put down before the mask is drawn, so what it covers is taken now.
    const cut = fromSelection && this.selection ? this._selectedHole() : null;
    this._edit('Add layer mask', () => {
      this._stampSelection();
      const mask = createCanvas(this.width, this.height), ctx = context(mask), all = { x: 0, y: 0, width: this.width, height: this.height };
      if (cut || hide) { ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, this.width, this.height); }
      cut?.(ctx);
      this._maskBoxes.set(mask, cut || hide ? all : null);
      layer.mask = mask;
    });
    return true;
  }
  /** A function that clears the pixels of the floating selection on an opaque black surface. */
  _selectedHole() {
    const { canvas: { width, height }, mask, transform } = this.selection;
    if (onWholePixels(transform) && !mask?.includes(0)) return ctx => ctx.clearRect(transform[4], transform[5], width, height);
    const area = selectionReach(this.selection, this);
    if (!area.width || !area.height) return () => {};
    const selected = this.selectionMask(area), part = new ImageData(area.width, area.height), words = new Uint32Array(part.data.buffer), black = new Uint32Array(Uint8Array.of(0, 0, 0, 255).buffer)[0];
    for (let pixel = 0; pixel < words.length; pixel++) if (!selected[pixel]) words[pixel] = black;
    return ctx => ctx.putImageData(part, area.x, area.y);
  }
  /** Remove a layer's mask. With `apply` the hidden parts are erased from the layer first. */
  removeLayerMask(layerId = this.activeLayerId, { apply = false } = {}) {
    const layer = this.layers.find(item => item.id === layerId);
    if (!layer?.mask) return false;
    this._edit(apply ? 'Apply layer mask' : 'Delete layer mask', () => {
      this._stampSelection();
      const box = apply ? this._maskBox(layer.mask) : null;
      if (box) eraseUnder(context(this._writable(layer, 'canvas', box)), layer.mask, box);
      layer.mask = null;
    });
    if (!this.activeLayer?.mask) this._maskEditing = false;
    return true;
  }
  /** Swap the hidden and shown parts of a layer's mask. */
  invertLayerMask(layerId = this.activeLayerId) {
    const layer = this.layers.find(item => item.id === layerId);
    if (!layer?.mask) return false;
    this._edit('Invert layer mask', () => {
      const inverted = createCanvas(this.width, this.height), ctx = context(inverted);
      ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, this.width, this.height);
      const all = { x: 0, y: 0, width: this.width, height: this.height }, box = this._maskBox(layer.mask);
      if (box) eraseUnder(ctx, layer.mask, box);
      // No alpha value is its own opposite, so every pixel changes.
      this._noteChange(layer.mask, inverted, all); this._maskBoxes.set(inverted, all);
      layer.mask = inverted;
    });
    return true;
  }
  /** While true, brush strokes on the active layer paint its mask: paint hides and the eraser reveals. */
  get maskEditing() { return Boolean(this._maskEditing && this.activeLayer?.mask); }
  set maskEditing(value) {
    const next = Boolean(value) && Boolean(this.activeLayer?.mask);
    if (next === this.maskEditing) return;
    if (this._transaction) this.commit();
    this._maskEditing = next; this._editEpoch++; this._changed();
  }
  /** The surface a brush stroke paints: the active layer's mask while mask editing, otherwise its pixels. */
  get paintCanvas() { return this.maskEditing ? this.activeLayer.mask : this.activeLayer.canvas; }
  /** A layer's pixels with its mask applied, for thumbnails and for formats that have no masks. */
  layerCanvas(layer) { return shownCanvas(layer); }
  selectLayer(layerId) {
    if (!this.layers.some(layer => layer.id === layerId) || this.activeLayerId === layerId) return;
    this.attempt(() => {
      if (this.selection) this.deselect();
      this._maskEditing = false;
      this.activeLayerId = layerId;
      this._editEpoch++;
      this._changed();
    });
  }
  setBackground(colorOrNull) {
    if (colorOrNull !== null && (typeof colorOrNull !== 'string' || !CSS.supports('color', colorOrNull))) throw new TypeError('Invalid background color.');
    this._edit('Background', () => { this.background = colorOrNull; });
  }

  setResolution(value) {
    const resolution = normalizeResolution(value);
    this._edit('Image resolution', () => { this.resolution = resolution; });
  }

  setSelectionTransparency(enabled, color = this.selectionKeyColor) {
    colorBytes(color);
    this.selectionTransparent = Boolean(enabled);
    this.selectionKeyColor = color;
    this._editEpoch++;
    this._changed();
  }

  _capture(x, y, width, height, polygon, options = {}, providedMask = null) {
    this.assertSelectionSize(width, height);
    const transparent = options.transparent ?? this.selectionTransparent;
    const key = transparent ? colorBytes(options.color ?? this.selectionKeyColor) : null;
    this._stampSelection();
    // Geometric ownership remains independent of pixel alpha and color keying.
    const layer = this.activeLayer, whole = layer.canvas, area = { x, y, width, height };
    const region = polygon ? polygonArea(polygon, area) : providedMask && regionOf(providedMask, width, height);
    const mask = providedMask ?? (region ? finish(region.bytes()) : rectangleMask(width,height));
    let canvas, before;
    if (!region && !key) {
      const all = width === whole.width && height === whole.height, { canvas: rest, old } = this._write(layer, 'canvas', area, { keep: !all });
      before = old;
      // What a snapshot keeps can itself be what is picked up.
      if (all && old) canvas = whole;
      else {
        canvas = old?.pieces?.[0].canvas;
        if (!canvas) {
          canvas = createCanvas(width, height);
          context(canvas).drawImage(whole, -x, -y); drawNow(canvas);
        }
        context(rest).clearRect(x, y, width, height);
      }
    } else if (!key && isSimple(region, { x: 0, y: 0, width, height })) {
      const all = { x: 0, y: 0, width, height }, { canvas: rest, old } = this._write(layer, 'canvas', area);
      before = old; canvas = createCanvas(width, height);
      context(canvas).drawImage(rest, -x, -y); drawNow(canvas);
      drawRegion(context(rest), region, all, null, { dx: x, dy: y });
      drawRegion(context(canvas), region.copy().invert(), all, null); drawNow(canvas);
    } else {
      const { canvas: rest, old } = this._write(layer, 'canvas', area), keyed = key && new Uint32Array(key.buffer)[0];
      before = old; canvas = createCanvas(width, height);
      for (const [top, rows] of bands(width, height)) {
        const pixels = context(rest).getImageData(x, y + top, width, rows), captured = new ImageData(width, rows), first = top * width, last = first + width * rows;
        const left = new Uint32Array(pixels.data.buffer), taken = new Uint32Array(captured.data.buffer);
        // Keyed pixels stay in the source, so selecting and deselecting in place is lossless.
        if (key) {
          for (let pixel = 0; pixel < left.length; pixel++) {
            if (!mask[first + pixel] || left[pixel] === keyed) continue;
            taken[pixel] = left[pixel]; left[pixel] = 0;
          }
        } else {
          // Selected pixels move in blocks, as long as they run on.
          for (let from = mask.indexOf(1, first); from >= 0 && from < last;) {
            const next = mask.indexOf(0, from), to = next < 0 ? last : Math.min(last, next);
            taken.set(left.subarray(from - first, to - first), from - first); left.fill(0, from - first, to - first);
            from = to < last ? mask.indexOf(1, to) : -1;
          }
        }
        context(canvas).putImageData(captured, 0, top); context(rest).putImageData(pixels, x, y + top);
      }
    }
    this.selection = makeSelection({ canvas, mask, layerId: this.activeLayerId, transform: translation(x, y), outlined: options.outlined });
    if (before) this._rememberSettled(layer.canvas, this.selection, before, { divided: !key });
  }
  selectRect(x, y, width, height, options = {}) {
    if (![x, y, width, height].every(Number.isFinite)) return;
    const x1 = Math.max(0, Math.min(this.width, Math.floor(Math.min(x, x + width))));
    const y1 = Math.max(0, Math.min(this.height, Math.floor(Math.min(y, y + height))));
    const x2 = Math.max(0, Math.min(this.width, Math.ceil(Math.max(x, x + width))));
    const y2 = Math.max(0, Math.min(this.height, Math.ceil(Math.max(y, y + height))));
    if (x2 <= x1 || y2 <= y1) return;
    this.assertSelectionSize(x2 - x1, y2 - y1);
    if (options.transparent ?? this.selectionTransparent) colorBytes(options.color ?? this.selectionKeyColor);
    this._startSelection('Select', () => this._capture(x1, y1, x2 - x1, y2 - y1, null, options));
  }
  selectPolygon(points, options = {}) {
    if (!Array.isArray(points) || points.length < 3) return;
    points = points.map(point => Array.isArray(point) ? { x: point[0], y: point[1] } : point);
    if (!points.every(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))) return;
    let x1 = this.width, y1 = this.height, x2 = 0, y2 = 0;
    for (const point of points) { x1 = Math.min(x1, point.x); y1 = Math.min(y1, point.y); x2 = Math.max(x2, point.x); y2 = Math.max(y2, point.y); }
    x1 = Math.max(0, Math.floor(x1)); y1 = Math.max(0, Math.floor(y1));
    x2 = Math.min(this.width, Math.ceil(x2)); y2 = Math.min(this.height, Math.ceil(y2));
    if (x2 <= x1 || y2 <= y1) return;
    this.assertSelectionSize(x2 - x1, y2 - y1);
    if (options.transparent ?? this.selectionTransparent) colorBytes(options.color ?? this.selectionKeyColor);
    this._startSelection('Free-form select', () => this._capture(x1, y1, x2 - x1, y2 - y1, points, options));
  }
  selectMask(target, mask) {
    if (!this.matchesEditTarget(target) || this.selection || this._transaction) {
      throw new Error('The drawing changed before object selection was applied.');
    }
    if (!(mask instanceof Uint8Array) || mask.length !== this.width * this.height) {
      throw new Error('The object mask does not match this drawing.');
    }
    for (let i = 0; i < mask.length; i++) if (mask[i] > 1) throw new Error('The object mask must contain binary selection values.');
    const area = regionOf(mask, this.width, this.height).bounds();
    if (!area) throw new Error('No object was selected. Try another point or box.');
    this.assertSelectionSize(area.width, area.height);
    const cropped = cropMask(mask, this.width, area);
    this._startSelection('Select object', () => this._capture(area.x, area.y, area.width, area.height, null, { transparent: false }, cropped));
  }
  invertSelection() { finish(this.invertSelectionSteps()); }
  *invertSelectionSteps() {
    if (!this.selection) { this.selectAll(); return; }
    const { width, height, selection, activeLayer: layer } = this, all = { x: 0, y: 0, width, height }, region = this._selectedRegion().copy().invert(), box = region.bounds();
    const edit = lift => this._edit('Invert selection', lift, { selection: true }), settled = selection.layerId === layer.id && this._settledEntry(layer.canvas, selection);
    if (!box || !settled?.divided || this._transaction?.outside) { yield* this._liftSteps(region, box && all, {}, edit); return; }
    // The selection was not moved, so what it left on the layer is what gets selected now, and the layer keeps what was selected.
    this.assertSelectionSize(width, height);
    const picked = layer.canvas, rest = createCanvas(width, height);
    paintSelection(context(rest), selection); drawNow(rest);
    const mask = yield* region.bytes();
    edit(() => {
      this._replaceSurface(layer, rest, all);
      this.selection = makeSelection({ canvas: picked, mask, layerId: layer.id });
      this._rememberSettled(rest, this.selection, settled.whole, settled);
    });
  }
  selectAll() { this.selectRect(0, 0, this.width, this.height); }
  /**
   * Select pixels whose color is within `tolerance` (0 to 255 per channel) of the pixel at (x, y).
   * `mode` is 'replace', 'add' or 'subtract'. Returns false when nothing was done.
   */
  selectByColor(x, y, options) { return finish(this.selectByColorSteps(x, y, options)); }
  /** Steps of `selectByColor`. The document changes in the last one. */
  *selectByColorSteps(x, y, { tolerance = 0, contiguous = true, sampleAll = false, mode = 'replace' } = {}) {
    if (![x, y, tolerance].every(Number.isFinite)) return false;
    if (!['replace', 'add', 'subtract'].includes(mode)) throw new TypeError('Unknown selection mode.');
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const combine = mode !== 'replace' && Boolean(this.selection);
    if (mode === 'subtract' && !combine) return false;
    if (!combine && this._transaction) this.commit();
    const pixels = this.searchPixels({ onlyActive: !sampleAll });
    let { region, bounds, onlyClear } = yield* findRegion(pixels, x, y, { tolerance, contiguous });
    if (combine) {
      const own = this._selectedRegion().copy();
      region = mode === 'add' ? own.add(region) : own.subtract(region);
      bounds = region.bounds();
    }
    yield* this._liftSteps(region, bounds, { outlined: true, clear: !combine && pixels.rawLayer && onlyClear }, lift => {
      if (combine) this._edit(mode === 'add' ? 'Add to selection' : 'Subtract from selection', lift, { selection: true });
      else this._startSelection('Magic wand', lift);
    });
    return true;
  }
  /** The pixels the floating selection covers, as a region of the document. Do not change it. */
  _selectedRegion() {
    const { width, height } = this, { canvas, mask, transform } = this.selection;
    if (!onWholePixels(transform)) return regionOf(this.selectionMask(), width, height);
    const own = mask ? regionOf(mask, canvas.width, canvas.height) : new Region(canvas.width, canvas.height).invert();
    return own.moved(width, height, transform[4], transform[5]);
  }
  /**
   * Steps that make the pixels of a region the floating selection, in place of the one there is. `area` holds the region, and is null when
   * that is empty. Both pictures are made ahead. The last step calls `edit` with the function that changes the document.
   */
  *_liftSteps(region, area, { outlined = false, clear = false }, edit) {
    if (!area) { edit(() => this._stampSelection()); return; }
    this.assertSelectionSize(area.width, area.height);
    // A transparent region on the actual layer already has an empty selection canvas
    // and leaves the source untouched. A composite or a masked layer can hide paint.
    const { width, height } = this, canvas = createCanvas(area.width, area.height), rest = clear ? null : createCanvas(width, height);
    if (rest) yield* divide(context(this._stampedLayer()), context(canvas), context(rest), region, area);
    const mask = yield* region.moved(area.width, area.height, -area.x, -area.y).bytes();
    edit(() => {
      this._stampSelection();
      const layer = this.activeLayer, whole = layer.canvas;
      // The layer may look again as it did before the selection, and then its pixels from back then say so.
      const twin = [...this._selectionSession?.before.near ?? []].find(([, { to, rect, exact }]) => to === whole && exact && !rect)?.[0];
      if (rest) this._replaceSurface(layer, rest, area);
      this.selection = makeSelection({ canvas, mask, layerId: layer.id, transform: translation(area.x, area.y), outlined });
      if (clear || layer.canvas !== whole) this._rememberSettled(layer.canvas, this.selection, whole, { twin, divided: true });
    });
  }
  deselect() { this.commitSelection(); }
  deleteSelection() { if (this.selection) this._edit('Delete selection', () => { this.selection = null; }, { selection: true, finishSelection: true }); }
  getSelectionGeometry({ zoom = 1 } = {}) {
    return this.selection ? selectionGeometry(this.selection, zoom) : null;
  }
  hitSelection(point, { zoom = 1 } = {}) {
    return this.selection ? hitSelectionGeometry(this.selection, point, zoom) : null;
  }
  _validateSelectionTransform(selection) {
    inverse(selection.transform);
    const { width, height } = selectionGeometry(selection).bounds;
    const [w, h] = dimensions(width, height);
    const sourcePixels = selection.canvas.width * selection.canvas.height;
    assertDocumentBudget(this.width, this.height, this._surfaces, Math.max(sourcePixels, w*h));
    return selection;
  }
  _setSelectionTransform(transform, label = 'Transform selection') {
    if (!this.selection) return;
    const next = this._validateSelectionTransform(makeSelection({ ...this.selection, transform }));
    if (next.transform.every((value, index) => value === this.selection.transform[index])) return;
    this._edit(label, () => { this.selection = next; }, { selection: true });
  }
  /**
   * While a selection is dragged, an object that stays the same for as long as nothing changes but the place, size and
   * angle of that selection. Null at any other time.
   */
  get selectionDrag() {
    const gesture = this._transaction?.selectionGesture;
    if (!gesture || !this.selection) return null;
    if (gesture.epoch !== this._editEpoch) { gesture.epoch = this._editEpoch; gesture.steady = {}; }
    return gesture.steady;
  }
  /** The part of the document the floating selection may draw on, as { left, top, right, bottom }. */
  get selectionReach() {
    if (!this.selection) return null;
    const { x, y, width, height } = selectionReach(this.selection, this);
    return { left: x, top: y, right: x + width, bottom: y + height };
  }
  /**
   * Everything that decides how the picture looks besides the place, size and angle of the floating selection, as a list of
   * values. The picture did not change otherwise while it stays equal. Null without a selection, and while code outside the engine may write.
   */
  get restingPicture() {
    if (!this.selection || this._transaction?.outside) return null;
    const surface = canvas => [canvas, canvas && (this._surfaceVersions.get(canvas) ?? 0)];
    return [this.width, this.height, this.background, this.selection.canvas, this.selection.layerId,
      ...this.groups.flatMap(({ id, visible, opacity }) => [id, visible, opacity]),
      ...this.layers.flatMap(({ id, visible, opacity, blend, clip, group, canvas, mask }) => [id, visible, opacity, blend, clip, group, ...surface(canvas), ...surface(mask)])];
  }
  beginSelectionTransform(hit, point) {
    if (!this.selection || !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite) ||
      !hit || !['move', 'resize', 'rotate'].includes(hit.kind) ||
      (hit.kind === 'resize' && (!Number.isInteger(hit.index) || hit.index < 0 || hit.index > 7))) return false;
    if (this._transaction) return false;
    this._open('Transform selection');
    this._transaction.selectionGesture = { hit: { ...hit }, start: [...point], source: this.selection, changed: this._selectionSession?.changed };
    return true;
  }
  updateSelectionTransform(point) {
    const gesture = this._transaction?.selectionGesture;
    if (!gesture || !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) return;
    const steady = gesture.epoch === this._editEpoch;
    this._setSelectionTransform(gestureTransform(gesture.source, gesture.hit, gesture.start, point));
    if (steady) gesture.epoch = this._editEpoch;
  }
  translateSelection(dx, dy) {
    if (!this.selection || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this._setSelectionTransform(multiply(translation(dx, dy), this.selection.transform), 'Move selection');
  }
  moveSelection(x, y) {
    if (!this.selection || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const bounds = this.getSelectionGeometry().bounds;
    this.translateSelection(Math.round(x)-bounds.x, Math.round(y)-bounds.y);
  }
  resizeSelection(width, height, { x, y, source = this.selection } = {}) {
    if (!this.selection || !source) return;
    [width, height] = dimensions(width, height);
    const geometry = selectionGeometry(source), [a, b, c, d, e, f] = source.transform;
    let transform = matrix([a*width/geometry.frameWidth, b*width/geometry.frameWidth,
      c*height/geometry.frameHeight, d*height/geometry.frameHeight, e, f]);
    if (x !== undefined || y !== undefined) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const bounds = selectionGeometry({ ...source, transform }).bounds;
      transform = multiply(translation(Math.round(x)-bounds.x, Math.round(y)-bounds.y), transform);
    }
    this._setSelectionTransform(transform, 'Resize selection');
  }
  selectionCanvas() {
    if (!this.selection) return null;
    this._validateSelectionTransform(this.selection);
    const { x, y, width, height } = this.getSelectionGeometry().bounds;
    const canvas = createCanvas(width, height);
    paintSelection(context(canvas), this.selection, -x, -y);
    return canvas;
  }
  /** The largest scale, at most 1, at which a pasted image of this size fits the document limits. 0 when nothing fits. */
  pasteScale(width, height, { growCanvas = false } = {}) {
    for (let scale = 1; scale > 0.001; scale *= 0.98) {
      const w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
      try {
        dimensions(w, h);
        assertDocumentBudget(growCanvas ? Math.max(this.width, w) : this.width, growCanvas ? Math.max(this.height, h) : this.height, this._surfaces, w * h);
        return scale;
      } catch {}
    }
    return 0;
  }
  /**
   * Paste a floating selection at a document position. `growCanvas` extends
   * the canvas to fit the image inside the same cancellable selection session.
   * With `owned` the selection takes the canvas itself, which has to come from `createCanvas` and then belongs to the document.
   */
  pasteCanvas(canvas, { x = 0, y = 0, growCanvas = false, owned = false } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('Paste requires a canvas.');
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new RangeError('Paste positions must be finite safe integers.');
    const width = growCanvas ? Math.max(this.width, x + canvas.width) : this.width;
    const height = growCanvas ? Math.max(this.height, y + canvas.height) : this.height;
    const [pastedWidth, pastedHeight] = dimensions(canvas.width, canvas.height);
    assertDocumentBudget(width, height, this._surfaces, pastedWidth * pastedHeight);
    this._startSelection('Paste', () => {
      this._stampSelection();
      if (width !== this.width || height !== this.height) this._replaceCanvasSurfaces(width, height);
      this.selection = makeSelection({ canvas: owned ? assertCanvasMemory(canvas) : copyPicture(canvas), transform: translation(x, y),
        mask: new Uint8Array(canvas.width * canvas.height).fill(1), layerId: this.activeLayerId });
    });
  }

  fill(x, y, color, tolerance = 0) { finish(this.fillSteps(x, y, color, { tolerance })); }
  /** Steps of `fill`. The document changes in the last one. `putDown` puts a floating selection down first, where `fill` paints in it. */
  *fillSteps(x, y, color, { tolerance = 0, putDown = false } = {}) {
    if (![x, y, tolerance].every(Number.isFinite)) return;
    if (typeof color !== 'string' || !CSS.supports('color', color)) throw new TypeError('Invalid fill color.');
    const replacement = colorBytes(color), selected = putDown ? null : this.selection, source = selected?.canvas ?? this._stampedLayer(), { width, height } = source;
    if (selected) [x, y] = mapPoint(inverse(selected.transform), [x, y]);
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= width || y >= height) { if (putDown) this.deselect(); return; }
    if (context(source).getImageData(x, y, 1, 1).data.every((value, index) => value === replacement[index])) { if (putDown) this.deselect(); return; }
    const allowed = selected?.mask ? regionOf(selected.mask, width, height) : null;
    const found = yield* findRegion(canvasPixels(source, context(source)), x, y, { tolerance, allowed });
    if (!selected) { yield* this.recolorSteps('Fill', found, replacement); return; }
    if (!found.bounds || !wouldChange(context(source), found.region, found.bounds, replacement)) return;
    const canvas = copy(source);
    yield* paintRegion(context(canvas), found.region, found.bounds, replacement);
    this._edit('Fill', () => { this.selection = makeSelection({ ...selected, canvas }); }, { selection: true });
  }

  /**
   * Steps that fill the area of a freehand outline, as { x, y } points, with a color [red, green, blue, alpha] laid over the pixels, or clear it
   * when `color` is null, in one edit. The area is what the free-form selection would take. Alpha lock and the layer mask are as for any paint edit.
   * A floating selection limits the edit, stays where it is and takes the paint. On a mask, paint hides and clearing shows. Returns false when the outline covers no pixel.
   */
  *outlineSteps(label, points, color = null) {
    if (!Array.isArray(points) || points.length < 3) return false;
    const shape = points.map(point => Array.isArray(point) ? { x: point[0], y: point[1] } : point);
    if (!shape.every(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))) return false;
    if (color && !(color.length === 4 && color.every(value => Number.isInteger(value) && value >= 0 && value <= 255))) throw new TypeError('Invalid outline color.');
    const selected = this.selection, onMask = this.maskEditing, layer = this.activeLayer;
    if (selected && !onMask) {
      const { canvas: source, mask } = selected, back = inverse(selected.transform);
      const region = yield* polygonRegion(shape.map(({ x, y }) => { const [u, v] = mapPoint(back, [x, y]); return { x: u, y: v }; }), source.width, source.height, createCanvas);
      if (mask) region.subtract(regionOf(mask, source.width, source.height).copy().invert());
      const box = region.bounds();
      if (!box) return false;
      yield;
      const owner = this.layers.find(item => item.id === selected.layerId);
      const { next: canvas } = yield* this._drawAhead(source, box, (ctx, part) => drawRegion(ctx, region, part, color), { lock: owner?.lockAlpha });
      this._edit(label, () => { this.selection = makeSelection({ ...selected, canvas }); }, { selection: true });
      return true;
    }
    const region = yield* polygonRegion(shape, this.width, this.height, createCanvas);
    if (selected) region.subtract(this._selectedRegion().copy().invert());
    const box = region.bounds();
    if (!box) return false;
    yield;
    const key = onMask ? 'mask' : 'canvas', ink = onMask && color ? [0, 0, 0, color[3]] : color;
    const area = box.width * box.height;
    if (area <= DRAWN_AT_ONCE && area * 2 <= this.width * this.height) {
      this._edit(label, () => drawRegion(context(this._writable(layer, key, box)), region, box, ink), { paint: !onMask, selection: Boolean(selected) });
      return true;
    }
    const { next, changed, pixels } = yield* this._drawAhead(layer[key], box, (ctx, part) => drawRegion(ctx, region, part, ink), { lock: !onMask && layer.lockAlpha });
    // The transparency is kept already, so this is no paint edit.
    this._edit(label, () => { if (changed) this._replaceSurface(layer, next, changed, { key, exact: true, pixels }); }, { selection: Boolean(selected) });
    return true;
  }

  serialize() { return this._projectData(canvas => canvas.toDataURL('image/png')); }

  /**
   * The text of a recovery copy. A layer that has not changed since the last copy keeps the PNG it was encoded to then.
   * Everything else is captured in one turn, so later edits stay out of the copy, and encoded in a worker.
   */
  recoveryText() { return this._encodeProject({ cache: true }); }
  /**
   * The text of a project file, for a save the user asked for. Captures every layer now, so edits made while it encodes
   * stay out of the file, and encodes every layer afresh in a worker.
   */
  projectText() { return this._encodeProject({ cache: false }); }
  async _encodeProject({ cache }) {
    // Painting from outside the engine can change any surface without telling it, so nothing is reused or kept then.
    const keep = cache && !this._transaction?.outside, sources = [];
    const live = new Set(this.layers.flatMap(layer => SURFACES.map(key => layer[key])).filter(Boolean));
    for (const surface of this._encoded.keys()) if (!live.has(surface)) this._encoded.delete(surface);
    let worker;
    try {
      const project = this._projectData(canvas => {
        const known = keep && this._encoded.get(canvas), version = this._surfaceVersions.get(canvas) ?? 0;
        sources.push(known && known.version === version ? { blob: known.blob }
          : { bitmap: createImageBitmap(canvas), surface: keep && live.has(canvas) ? canvas : null, version });
        return sources.length - 1;
      });
      worker = new Worker(new URL('./recovery-worker.js', import.meta.url), { type: 'module' });
      const items = await Promise.all(sources.map(async ({ blob, bitmap }) => blob ? { blob } : { bitmap: await bitmap }));
      const { text, blobs } = await new Promise((resolve, reject) => {
        worker.onerror = () => reject(new Error('Could not encode this drawing.'));
        worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
        worker.postMessage({ project, items, limit: PAINT_LIMITS.maxEncodedProjectBytes,
          message: `The project exceeds the ${describeBytes(PAINT_LIMITS.maxEncodedProjectBytes)} file limit.` }, items.flatMap(item => item.bitmap ?? []));
      });
      // Keep a PNG only for a surface that is still in the drawing and has not changed since it was captured.
      const stillLive = new Set(this.layers.flatMap(layer => SURFACES.map(key => layer[key])).filter(Boolean));
      sources.forEach(({ surface, version }, index) => {
        if (surface && blobs[index] && stillLive.has(surface) && (this._surfaceVersions.get(surface) ?? 0) === version) this._encoded.set(surface, { version, blob: blobs[index] });
      });
      return text;
    } finally {
      worker?.terminate();
      // A bitmap that did not reach the worker shares the pixels of its layer, and the next edit of that layer would have to copy them.
      for (const { bitmap } of sources) bitmap?.then(image => image.close(), () => {});
    }
  }
  _projectData(encode) {
    return { format: PROJECT.format, version: PROJECT.schemaVersion, width: this.width, height: this.height,
      background: this.background, resolution: this.resolution, activeLayerId: this.activeLayerId, ...(this.guides ? { guides: this.guides } : {}),
      ...(this.groups.length ? { groups: this.groups.map(({ tag, ...group }) => tag ? { ...group, tag } : group) } : {}),
      layers: this.layers.map(layer => {
        let canvas = layer.canvas;
        if (this.selection?.layerId === layer.id) {
          canvas = copy(canvas);
          paintSelection(context(canvas), this.selection);
        }
        return { ...(layer.paths ? { paths:layer.paths } : {}), ...(layer.adjustment ? { adjustment:layer.adjustment } : {}),
          id: layer.id, name: layer.name, visible: layer.visible, opacity: layer.opacity, ...(layer.blend && layer.blend !== 'normal' ? { blend: layer.blend } : {}),
          ...(layer.lockAlpha ? { lockAlpha: true } : {}), ...(layer.clip ? { clip: true } : {}), ...(layer.tag ? { tag: layer.tag } : {}), ...(layer.group ? { group: layer.group } : {}), ...(layer.mask ? { mask: encode(layer.mask) } : {}), png: encode(canvas) };
      }) };
  }
  _publishLoaded({ width, height, background, resolution, layers, activeLayerId, groups = [], guides = null }) {
    this.width = width; this.height = height; this.background = background; this._moved();
    this.resolution = resolution;
    this.guides = guides;
    this.groups = groups.map(group => ({ id: group.id, name: group.name, visible: group.visible, opacity: group.opacity, tag: tagOf(group.tag) }));
    this.layers = layers; this.activeLayerId = activeLayerId; this.selection = null;
    this._transaction = null; this._selectionSession = null; this._settlement = null; this._maskEditing = false;
    this._undo = []; this._redo = []; this._compositeScratch = this._maskScratch = null; this._encoded.clear();
    this._editEpoch++;
    this._revision = this._savedRevision = this._documentStartRevision = this._nextRevision++;
    this._changed();
  }
  loadRaster(data) {
    if (!data || !Number.isInteger(data.width) || !Number.isInteger(data.height)) throw new Error('Raster dimensions must be integers.');
    const { width, height, background, activeLayerId } = data;
    const resolution = normalizeResolution(data.resolution);
    validateLoadedLayers(data);
    assertDocumentBudget(width, height, data.layers.length);
    const expectedBytes = width * height * 4;
    // Validate every source buffer before allocating canvases or replacing the current document. A layer holds its pixels as
    // `rgba` bytes, or as a document sized `canvas` of the caller's that the document takes over.
    for (const layer of data.layers) {
      if (layer.canvas !== undefined) { if (typeof layer.canvas.getContext !== 'function' || layer.canvas.width !== width || layer.canvas.height !== height) throw new Error('Raster layer canvas size does not match the document.'); }
      else if (!(layer.rgba instanceof Uint8Array) || layer.rgba.byteLength !== expectedBytes) throw new Error('Raster layer pixel length does not match the document.');
    }
    const layers = data.layers.map(layer => {
      let canvas = layer.canvas && assertCanvasMemory(layer.canvas);
      if (canvas === undefined) {
        canvas = createCanvas(width, height);
        const ctx = context(canvas), pixels = ctx.createImageData(width, height);
        pixels.data.set(layer.rgba);
        ctx.putImageData(pixels, 0, 0);
      }
      return { id: layer.id, name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend ?? 'normal', lockAlpha: layer.lockAlpha === true, clip: layer.clip === true, tag: tagOf(layer.tag), group: layer.group ?? null, mask: null, canvas };
    });
    this._publishLoaded({ width, height, background, resolution, layers, activeLayerId, groups: data.groups });
  }
  /**
   * Open a decoded picture as a one-layer document, using its canvas as the layer. Nothing is encoded or copied unless the
   * canvas was made without the engine's read-back setting. Pass the edit target captured before decoding to refuse the
   * open when the drawing changed meanwhile.
   */
  loadPicture({ canvas, resolution }, target) {
    if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('A picture needs a canvas.');
    const [width, height] = dimensions(canvas.width, canvas.height);
    assertDocumentBudget(width, height, 1);
    if (target !== undefined && !this.matchesEditTarget(target)) throw new Error('Open canceled because the drawing changed while the picture was decoding.');
    const surface = context(canvas).getContextAttributes?.().willReadFrequently === true ? assertCanvasMemory(canvas) : copyPicture(canvas);
    this._publishLoaded({ width, height, background: null, resolution: normalizeResolution(resolution), activeLayerId: 'imported',
      layers: [{ id: 'imported', name: 'Layer 1', visible: true, opacity: 1, blend: 'normal', lockAlpha: false, clip: false, tag: null, group: null, mask: null, canvas: surface }] });
  }
  async load(data) {
    const target = this.captureEditTarget();
    const ensureCurrent = () => {
      if (!this.matchesEditTarget(target)) throw new Error('Open canceled because the drawing changed while the project was decoding.');
    };
    if (!data || !PROJECT.readableFormats.includes(data.format) || data.version !== PROJECT.schemaVersion) throw new Error('Unsupported SJ Paint project format.');
    const [width, height] = dimensions(data.width, data.height);
    const guides = readGuides(data.guides);
    const resolution = normalizeResolution(data.resolution);
    validateLoadedLayers(data);
    assertDocumentBudget(width, height, data.layers.reduce((count, layer) => count + (layer.mask === undefined ? 1 : 2), 0));
    const layers = [];
    let encodedBytes = 0;
    // Check every encoded header before allocating any layer canvas or decoding images.
    for (const layer of data.layers) {
      if (typeof layer.png !== 'string' || !layer.png.startsWith('data:image/png;base64,')) throw new Error('Invalid project layer PNG.');
      encodedBytes += layer.png.length;
      if (encodedBytes > PAINT_LIMITS.maxEncodedProjectBytes) throw new RangeError(`Encoded project layers exceed the ${describeBytes(PAINT_LIMITS.maxEncodedProjectBytes)} input limit.`);
      checkPngDimensions(layer.png, width, height);
      if (layer.mask !== undefined) {
        if (typeof layer.mask !== 'string' || !layer.mask.startsWith('data:image/png;base64,')) throw new Error('Invalid project layer mask.');
        encodedBytes += layer.mask.length;
        if (encodedBytes > PAINT_LIMITS.maxEncodedProjectBytes) throw new RangeError(`Encoded project layers exceed the ${describeBytes(PAINT_LIMITS.maxEncodedProjectBytes)} input limit.`);
        checkPngDimensions(layer.mask, width, height);
      }
    }
    // Decode sequentially, and publish the new document only after every layer is valid.
    const decode = async (url, message) => {
      const image = await imageFromURL(url);
      try {
        ensureCurrent();
        if (image.width !== width || image.height !== height) throw new Error(message);
        const canvas = createCanvas(width, height);
        context(canvas).drawImage(image, 0, 0);
        return canvas;
      } finally { image.close(); }
    };
    for (const layer of data.layers) {
      const canvas = await decode(layer.png, 'Project layer dimensions do not match the document.');
      const mask = layer.mask === undefined ? null : await decode(layer.mask, 'Project layer mask dimensions do not match the document.');
      layers.push({ ...readLayerKind(layer,canvas), id: layer.id, name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend ?? 'normal', lockAlpha: layer.lockAlpha === true, clip: layer.clip === true, tag: tagOf(layer.tag), group: layer.group ?? null, mask, canvas });
    }
    ensureCurrent();
    this._publishLoaded({ width, height, background: data.background, resolution, layers, activeLayerId: data.activeLayerId, groups: data.groups, guides });
  }
}
