import { clamp } from './math.js';
import { haveMemory, memoryError } from './canvas-memory.js';

export const BRUSHES = [
  { id: 'pencil', label: 'Pencil' },
  { id: 'brush', label: 'Brush' },
  { id: 'calligraphy', label: 'Calligraphy brush' },
  { id: 'calligraphy-pen', label: 'Calligraphy pen' },
  { id: 'airbrush', label: 'Airbrush' },
  { id: 'oil', label: 'Oil brush' },
  { id: 'crayon', label: 'Crayon' },
  { id: 'marker', label: 'Marker' },
  { id: 'natural-pencil', label: 'Natural pencil' },
  { id: 'watercolor', label: 'Watercolor brush' },
];

const TAU = Math.PI * 2;
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;

/** The color, size, opacity and seed an SJ stroke starts from, with unusable values replaced. `opacity` includes the canvas alpha. */
export function sjStrokeOptions(ctx, options) {
  const color = /^#[0-9a-f]{6}$/i.test(options.color ?? '') ? options.color : '#000000';
  const size = Math.max(1, finite(options.size, 8)), opacity = clamp(finite(options.opacity, 1), 0, 1) * ctx.globalAlpha;
  return { color, size, opacity, seed: options.seed ?? Math.floor(Math.random() * 4294967296) };
}

export function randomSource(seed) {
  let state = 2166136261;
  for (const character of String(seed)) {
    state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  }
  return () => {
    state += 0x6D2B79F5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSurface(canvas, contextOptions) {
  const surface = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(canvas.width, canvas.height)
    : (canvas.ownerDocument ?? globalThis.document).createElement('canvas');
  surface.width = canvas.width;
  surface.height = canvas.height;
  const context = surface.getContext('2d', contextOptions);
  if (!context) throw new Error('A 2D canvas context is required to paint.');
  // In main memory this takes no extra time. A surface on the graphics card is checked by finishSurfaces().
  if (contextOptions?.willReadFrequently && !haveMemory([surface])) { surface.width = surface.height = 0; throw memoryError(); }
  return { canvas: surface, context };
}
/**
 * Free the surfaces of a stroke at once. Throws when one had no memory, because the picture is missing pixels then and the
 * edit must be cancelled. Waiting for the graphics card takes milliseconds, so this is done at the end of a stroke, and not
 * at all for one that is only shown on screen (`display`). `artwork` is what the stroke used from an `artworkCache`.
 */
export function finishSurfaces(surfaces, { display = false } = {}, artwork = null) {
  const used = surfaces.filter(surface => surface?.canvas.width);
  try {
    if (display) return;
    if (artwork) artwork.check(used); else if (used.length && !haveMemory(used.map(({ canvas }) => canvas))) throw memoryError();
  } finally { for (const { canvas } of used) canvas.width = canvas.height = 0; }
}
/**
 * The { move, flush, end } of a stroke, from functions that do the work. `release` lets go of the scratch surfaces and returns
 * them. They are freed at the end, and as soon as something fails. After that the stroke does nothing more.
 */
export function strokeSteps({ move, flush, end, release, artwork }, options) {
  let open = true;
  const step = (work, last = false) => (...values) => {
    if (!open) return;
    let done = false;
    try { work(...values); done = true; }
    finally { if (last || !done) { open = false; if (!done) artwork?.drop(); finishSurfaces(release(), done ? options : { display: true }, artwork); } }
  };
  return { move: step(move), end: step(end, true), ...(flush && { flush: step(flush) }) };
}

const ARTWORK_PIXELS = 16e6;
/**
 * Artwork that is drawn once and stamped by this stroke and later ones, up to `most` pixels and `count` pieces. The piece that
 * was not used for longest goes first. `get` takes the `usedArtwork` of a stroke, and `make`, which returns { canvas, ... },
 * with the artwork it was drawn from as `from`.
 */
export function artworkCache({ most = ARTWORK_PIXELS, count = Infinity } = {}) {
  const kept = new Map(); let pixels = 0;
  const drop = (key, piece) => { if (kept.get(key) === piece) { kept.delete(key); pixels -= piece.pixels; } };
  return {
    get(key, used, make) {
      let piece = kept.get(key);
      if (piece) kept.delete(key);
      else {
        piece = make(); piece.pixels = piece.canvas.width * piece.canvas.height; piece.drop = () => drop(key, piece);
        pixels += piece.pixels;
      }
      kept.set(key, piece);
      for (const [old, other] of kept) { if (old === key || pixels <= most && kept.size <= count) break; drop(old, other); }
      used?.add(piece);
      return piece;
    },
  };
}
/**
 * The kept artwork a stroke has used that is not known to have memory. Checking one piece takes as long as checking many, so that
 * happens at the end. What a stroke that was only shown has made is checked by the first stroke on the drawing that uses it.
 */
export function usedArtwork() {
  let unchecked = new Set(), pixels = 0;
  return {
    add(piece) {
      if (piece.checked || unchecked.has(piece)) return;
      if (piece.from) this.add(piece.from);
      unchecked.add(piece); pixels += piece.pixels;
      // The stroke keeps these from being freed, so there is a limit.
      if (pixels > ARTWORK_PIXELS) this.check();
    },
    /** Throws when a piece or one of `surfaces` has no memory. None of the artwork is used again then. */
    check(surfaces = []) {
      if (!haveMemory([...surfaces, ...unchecked].map(({ canvas }) => canvas))) { this.drop(); throw memoryError(); }
      for (const piece of unchecked) { piece.checked = true; piece.from = null; }
      unchecked = new Set(); pixels = 0;
    },
    /** Do not use the unchecked artwork again. */
    drop() { for (const piece of unchecked) piece.drop(); unchecked = new Set(); pixels = 0; },
  };
}

/** A picture with more pixels than this is large: too much to send to the graphics card whole. */
export const LARGE_PIXELS = 32 * 1024 * 1024;
// On a large picture a stroke keeps its scratch surfaces in main memory, where the layer is. On the graphics card each
// one is sent back and forth whole until Chromium moves it to main memory itself, which stalls the start of every stroke.
/** A scratch surface the size of `canvas` for one stroke on it. */
export function strokeSurface(canvas, contextOptions) {
  return makeSurface(canvas, canvas.width * canvas.height > LARGE_PIXELS ? { ...contextOptions, willReadFrequently: true } : contextOptions);
}

/**
 * A scratch surface with `canvas` as it is before a stroke. `before` is a canvas that holds the same pixels and that the
 * stroke does not write to, such as `paintedFrom` of the document. Without it the next write to `canvas` needs memory for
 * one more copy, until the drawing of the surface is done, so this makes sure that write is not lost: on a large picture by
 * drawing the surface now, otherwise by giving `canvas` its own pixels.
 */
export function pixelsBefore(canvas, { before, display = false } = {}) {
  const surface = strokeSurface(canvas);
  surface.context.drawImage(before ?? canvas, 0, 0);
  if (!before && !display && !haveMemory([canvas.width * canvas.height > LARGE_PIXELS ? surface.canvas : canvas])) { finishSurfaces([surface], { display: true }); throw memoryError(); }
  return surface;
}

function ellipse(context, x, y, radiusX, radiusY, angle = 0) {
  context.beginPath();
  context.ellipse(x, y, radiusX, radiusY, angle, 0, TAU);
  context.fill();
}

/**
 * Paint a distance-sampled stroke. A separate paint layer applies the requested
 * opacity once, even where dabs overlap. Coordinates use the caller's current
 * canvas transform. The caller owns pointer capture and should call end().
 * `onPaint` receives each changed region as { left, top, right, bottom } in canvas pixels.
 * With `batch`, move() only collects dabs and flush() puts them on the canvas, so a caller can do that once per frame.
 */
export function createStroke(ctx, tool, options = {}) {
  if (!BRUSHES.some((brush) => brush.id === tool)) {
    throw new RangeError(`Unknown brush: ${tool}`);
  }

  const color = options.color ?? '#000000';
  const size = Math.max(0.5, finite(options.size, 8));
  const opacity = clamp(finite(options.opacity, 1), 0, 1) * ctx.globalAlpha;
  const random = randomSource(options.seed ?? Math.floor(Math.random() * 4294967296));
  const transform = ctx.getTransform();
  const pressureSensitive = !['marker', 'calligraphy-pen', 'airbrush'].includes(tool);
  const spacing = Math.max(0.35, size * (tool === 'airbrush' ? 0.16 : tool === 'watercolor' ? 0.13 : 0.075));
  const pigmentOpacity = tool === 'marker' ? 0.58 : tool === 'watercolor' ? 0.28 : 1;
  let base;
  let paint;
  let previous;
  let lastDab;
  let distanceToDab = spacing;
  let dirty;

  function initialize() {
    base = pixelsBefore(ctx.canvas, options);
    paint = strokeSurface(ctx.canvas);
    paint.context.setTransform(transform);
  }

  function markDirty(x, y, radius) {
    const points = [
      [x - radius, y - radius], [x + radius, y - radius],
      [x - radius, y + radius], [x + radius, y + radius],
    ].map(([px, py]) => ({
      x: transform.a * px + transform.c * py + transform.e,
      y: transform.b * px + transform.d * py + transform.f,
    }));
    const left = Math.floor(Math.min(...points.map((point) => point.x))) - 2;
    const top = Math.floor(Math.min(...points.map((point) => point.y))) - 2;
    const right = Math.ceil(Math.max(...points.map((point) => point.x))) + 2;
    const bottom = Math.ceil(Math.max(...points.map((point) => point.y))) + 2;
    dirty = dirty ? {
      left: Math.min(dirty.left, left), top: Math.min(dirty.top, top),
      right: Math.max(dirty.right, right), bottom: Math.max(dirty.bottom, bottom),
    } : { left, top, right, bottom };
  }

  function dab(x, y, pressure, angle) {
    const context = paint.context;
    const radius = size * (pressureSensitive ? 0.45 + pressure * 1.1 : 1) / 2;
    const grainCount = Math.min(240, Math.max(12, Math.ceil(radius * 5)));
    context.save();
    try {
      context.fillStyle = color;
      context.strokeStyle = color;
      context.lineCap = 'round';

      if (tool === 'pencil' || tool === 'brush') {
        ellipse(context, x, y, radius, radius);
      } else if (tool === 'calligraphy' || tool === 'calligraphy-pen') {
        ellipse(context, x, y, radius, Math.max(0.3, radius * (tool === 'calligraphy' ? 0.23 : 0.1)), -Math.PI / 4);
      } else if (tool === 'marker') {
        context.translate(x, y);
        context.rotate(-Math.PI / 6);
        context.fillRect(-radius, -radius * 0.35, radius * 2, radius * 0.7);
      } else if (tool === 'airbrush') {
        // Uniform disk candidates with a soft radial acceptance function.
        for (let index = 0; index < grainCount; index += 1) {
          const theta = random() * TAU;
          const distance = Math.sqrt(random());
          const accepted = random() < (1 - distance) * 0.85;
          const droplet = Math.max(0.35, radius * (0.012 + random() * 0.025));
          if (!accepted) continue;
          context.globalAlpha = 0.2 + random() * 0.65;
          ellipse(context, x + Math.cos(theta) * distance * radius, y + Math.sin(theta) * distance * radius, droplet, droplet);
        }
      } else if (tool === 'oil') {
        context.globalAlpha = 0.9;
        ellipse(context, x, y, radius, radius * 0.86, angle);
        // Bristles leave thin streaks parallel to the direction of travel.
        context.translate(x, y);
        context.rotate(angle);
        for (let index = 0; index < grainCount / 2; index += 1) {
          const offset = (random() * 2 - 1) * radius * 0.8;
          const reach = Math.sqrt(Math.max(0, radius * radius - offset * offset)) * 0.8;
          context.strokeStyle = index % 4 === 0 ? (options.secondaryColor ?? '#ffffff') : color;
          context.globalAlpha = index % 4 === 0 ? 0.07 : 0.4;
          context.lineWidth = Math.max(0.4, radius * (0.015 + random() * 0.035));
          context.beginPath();
          context.moveTo(-reach, offset);
          context.lineTo(reach, offset);
          context.stroke();
        }
      } else if (tool === 'crayon' || tool === 'natural-pencil') {
        context.globalAlpha = tool === 'crayon' ? 0.055 : 0.035;
        ellipse(context, x, y, radius, radius);
        for (let index = 0; index < grainCount; index += 1) {
          const theta = random() * TAU;
          const distance = Math.sqrt(random()) * radius;
          const grain = Math.max(0.25, radius * (0.015 + random() * 0.045));
          context.globalAlpha = (tool === 'crayon' ? 0.3 : 0.2) * (0.4 + pressure) * (0.3 + random());
          ellipse(context, x + Math.cos(theta) * distance, y + Math.sin(theta) * distance, grain, grain * 0.6, -Math.PI / 4);
        }
      } else if (tool === 'watercolor') {
        const gradient = context.createRadialGradient(x, y, radius * 0.12, x, y, radius);
        gradient.addColorStop(0, color);
        gradient.addColorStop(0.65, color);
        gradient.addColorStop(1, 'transparent');
        context.globalAlpha = 0.14;
        context.fillStyle = gradient;
        ellipse(context, x, y, radius, radius);
        // Uneven pigment at the wet edge gives each wash a soft organic rim.
        context.fillStyle = color;
        for (let index = 0; index < 7; index += 1) {
          const theta = random() * TAU;
          const distance = radius * (0.55 + random() * 0.2);
          context.globalAlpha = 0.025 + random() * 0.025;
          ellipse(context, x + Math.cos(theta) * distance, y + Math.sin(theta) * distance, radius * 0.2, radius * 0.13, theta);
        }
      }
    } finally {
      context.restore();
    }
    markDirty(x, y, radius * 1.1);
    lastDab = { x, y, pressure, angle };
  }

  function composite() {
    if (!dirty) return;
    const left = clamp(dirty.left, 0, ctx.canvas.width);
    const top = clamp(dirty.top, 0, ctx.canvas.height);
    const width = clamp(dirty.right, 0, ctx.canvas.width) - left;
    const height = clamp(dirty.bottom, 0, ctx.canvas.height) - top;
    dirty = undefined;
    if (width <= 0 || height <= 0) return;
    ctx.save();
    try {
      ctx.resetTransform();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.filter = 'none';
      ctx.clearRect(left, top, width, height);
      ctx.drawImage(base.canvas, left, top, width, height, left, top, width, height);
      ctx.globalAlpha = opacity * pigmentOpacity;
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(paint.canvas, left, top, width, height, left, top, width, height);
    } finally {
      ctx.restore();
    }
    options.onPaint?.({ left, top, right: left + width, bottom: top + height });
  }

  function move(x, y, pressure = 0.5) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || opacity === 0) return;
    const point = { x, y, pressure: clamp(finite(pressure, 0.5), 0, 1) };
    if (!previous) {
      initialize();
      dab(x, y, point.pressure, 0);
      previous = point;
      if (!options.batch) composite();
      return;
    }
    const dx = x - previous.x;
    const dy = y - previous.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.0001) return;
    const angle = Math.atan2(dy, dx);
    let consumed = distanceToDab;
    while (consumed <= distance) {
      const fraction = consumed / distance;
      dab(previous.x + dx * fraction, previous.y + dy * fraction,
        previous.pressure + (point.pressure - previous.pressure) * fraction, angle);
      consumed += spacing;
    }
    distanceToDab = consumed - distance;
    previous = point;
    if (!options.batch) composite();
  }

  function end() {
    if (previous && lastDab && Math.hypot(previous.x - lastDab.x, previous.y - lastDab.y) > spacing * 0.25) {
      dab(previous.x, previous.y, previous.pressure, lastDab.angle);
    }
    composite();
  }

  return strokeSteps({ move, end, flush: composite, release: () => [base, paint] }, options);
}
