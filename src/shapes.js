import { createCanvas } from './engine.js';
import { createSjStroke } from './sj-brushes.js';

const TEXTURED_STYLES = new Set(['crayon', 'marker', 'oil', 'natural-pencil', 'watercolor']);
const patternCaches = new WeakMap();
const TEXTURE_SIZE = 64;
const MAX_CACHED_PATTERNS = 24;

/**
 * Small, repeatable pigment masks approximate the named drawing media. These
 * are Canvas textures, not reproductions of Microsoft's proprietary rasters.
 * Cost is bounded by tile size, independent of the shape's document area.
 * With `draft` the tile lies in main memory. That fills a canvas there about eight times as fast and rounds some pixels
 * a step or two differently, so it is for shapes that are not on the layer yet.
 */
function shapePaint(ctx, style, color, draft) {
  if (!TEXTURED_STYLES.has(style)) return color;
  let cache = patternCaches.get(ctx);
  if (!cache) {
    cache = new Map();
    patternCaches.set(ctx, cache);
  }
  const key = `${style}\0${color}\0${draft}`;
  if (cache.has(key)) {
    const cached = cache.get(key);
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }

  const tile = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(TEXTURE_SIZE, TEXTURE_SIZE)
    : (ctx.canvas.ownerDocument ?? globalThis.document).createElement('canvas');
  tile.width = tile.height = TEXTURE_SIZE;
  const texture = tile.getContext('2d');
  if (!texture) throw new Error('A 2D canvas context is required for shape textures.');
  const pixels = texture.createImageData(TEXTURE_SIZE, TEXTURE_SIZE);
  let seed = 0x9E3779B9;
  const noise = () => {
    seed = Math.imul(seed ^ (seed >>> 16), 0x21F0AAAD);
    seed = Math.imul(seed ^ (seed >>> 15), 0x735A2D97);
    seed ^= seed >>> 15;
    return (seed >>> 0) / 4294967296;
  };
  for (let y = 0; y < TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < TEXTURE_SIZE; x += 1) {
      const grain = noise();
      const phaseX = x / TEXTURE_SIZE * Math.PI * 2;
      const phaseY = y / TEXTURE_SIZE * Math.PI * 2;
      let alpha;
      switch (style) {
        case 'crayon':
          alpha = grain < 0.2 ? 0 : 0.18 + grain * 0.72;
          break;
        case 'marker':
          alpha = 0.54 + Math.sin(phaseY * 4) * 0.025 + grain * 0.025;
          break;
        case 'oil':
          alpha = 0.8 + Math.sin(phaseY * 13 + Math.sin(phaseX) * 0.5) * 0.12 + grain * 0.08;
          break;
        case 'natural-pencil': {
          const tooth = Math.sin((phaseX + phaseY) * 17) * 0.1;
          alpha = grain < 0.48 ? 0.025 : 0.15 + grain * 0.45 + tooth;
          break;
        }
        case 'watercolor':
          alpha = 0.3 + Math.sin(phaseX + Math.sin(phaseY)) * 0.065
            + Math.cos(phaseY * 2 - Math.sin(phaseX * 2)) * 0.045 + grain * 0.025;
          break;
      }
      const index = (y * TEXTURE_SIZE + x) * 4;
      pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = 255;
      pixels.data[index + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    }
  }
  texture.putImageData(pixels, 0, 0);
  texture.globalCompositeOperation = 'source-in';
  texture.fillStyle = color;
  texture.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  const held = draft ? createCanvas(TEXTURE_SIZE, TEXTURE_SIZE) : tile;
  if (draft) held.getContext('2d').putImageData(texture.getImageData(0, 0, TEXTURE_SIZE, TEXTURE_SIZE), 0, 0);
  const pattern = ctx.createPattern(held, 'repeat');
  if (!pattern) throw new Error('Could not create a shape texture.');
  if (cache.size >= MAX_CACHED_PATTERNS) cache.delete(cache.keys().next().value);
  cache.set(key, pattern);
  return pattern;
}

/**
 * Forward path calls to a context and keep each subpath as a list of points.
 * Curves are flattened into short segments, which is enough for brush stamps.
 */
function pathTracer(ctx) {
  const subpaths = [];
  let current = null, start = null;
  const begin = (x, y) => { current = [[x, y]]; start = [x, y]; subpaths.push(current); };
  const to = (x, y) => { if (!current) begin(x, y); else current.push([x, y]); };
  const last = () => current?.at(-1) ?? [0, 0];
  const segments = length => Math.max(8, Math.min(200, Math.ceil(length / 4)));
  return {
    subpaths,
    moveTo(x, y) { ctx.moveTo(x, y); begin(x, y); },
    lineTo(x, y) { ctx.lineTo(x, y); to(x, y); },
    closePath() { ctx.closePath(); if (current && start) { current.push([...start]); const [x, y] = start; begin(x, y); } },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      ctx.bezierCurveTo(ax, ay, bx, by, x, y);
      const [sx, sy] = last(), count = segments(Math.hypot(ax - sx, ay - sy) + Math.hypot(bx - ax, by - ay) + Math.hypot(x - bx, y - by));
      for (let i = 1; i <= count; i++) { const t = i / count, u = 1 - t; to(u * u * u * sx + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x, u * u * u * sy + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y); }
    },
    quadraticCurveTo(ax, ay, x, y) {
      ctx.quadraticCurveTo(ax, ay, x, y);
      const [sx, sy] = last(), count = segments(Math.hypot(ax - sx, ay - sy) + Math.hypot(x - ax, y - ay));
      for (let i = 1; i <= count; i++) { const t = i / count, u = 1 - t; to(u * u * sx + 2 * u * t * ax + t * t * x, u * u * sy + 2 * u * t * ay + t * t * y); }
    },
    // Only full, unrotated ellipses are used by the shapes.
    ellipse(cx, cy, rx, ry, rotation, from, until) {
      ctx.ellipse(cx, cy, rx, ry, rotation, from, until);
      const count = segments(Math.PI * (rx + ry));
      current = null;
      for (let i = 0; i <= count; i++) { const a = from + (until - from) * i / count; to(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); }
    },
    rect(x, y, width, height) { ctx.rect(x, y, width, height); begin(x, y); to(x + width, y); to(x + width, y + height); to(x, y + height); to(x, y); },
    roundRect(x, y, width, height, radius) {
      ctx.roundRect(x, y, width, height, radius);
      const r = Math.min(radius, width / 2, height / 2), corner = (cx, cy, from) => { for (let i = 0; i <= 8; i++) { const a = from + Math.PI / 2 * i / 8; to(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } };
      current = null;
      corner(x + width - r, y + r, -Math.PI / 2); corner(x + width - r, y + height - r, 0); corner(x + r, y + height - r, Math.PI / 2); corner(x + r, y + r, Math.PI);
      to(x + width - r, y);
    },
  };
}

/** Where a shape ends when Shift holds its angle or its proportions. */
function constrainedEnd(type, x0, y0, x1, y1) {
  if (type === 'line' || type === 'curve') {
    const distance = Math.hypot(x1 - x0, y1 - y0);
    const angle = Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) * Math.PI / 4;
    return [x0 + Math.cos(angle) * distance, y0 + Math.sin(angle) * distance];
  }
  const size = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return [x0 + (x1 < x0 ? -size : size), y0 + (y1 < y0 ? -size : size)];
}

// Curves of these shapes have control points outside the frame, at most this share of its size.
const OVERHANG = { heart: .1, 'cloud-callout': .1 };
/**
 * A box around everything that drawShape() paints with the same arguments, as { left, top, right, bottom }, or null when that
 * is not known. The marks of an SJ brush outline can land far from the path.
 */
export function shapeBox(type, x0, y0, x1, y1, options = {}) {
  const { lineWidth = 2, outline = 'solid', outlineBrush, constrain = false, points, controlPoints } = options;
  if (outline.startsWith('sj-') && outlineBrush || ![x0, y0, x1, y1, lineWidth].every(Number.isFinite)) return null;
  if (constrain) [x1, y1] = constrainedEnd(type, x0, y0, x1, y1);
  const inside = [[x0, y0], [x1, y1], ...(type === 'polygon' && points || type === 'curve' && controlPoints || []).map(({ x, y }) => [x, y])];
  const xs = inside.map(([x]) => x), ys = inside.map(([, y]) => y), left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
  // Two more pixels hold the smoothed rim.
  const over = OVERHANG[type] ?? 0, edge = (outline === 'none' ? 0 : Math.max(.1, lineWidth) / 2) + 2;
  return { left: left - (right - left) * over - edge, top: top - (bottom - top) * over - edge, right: right + (right - left) * over + edge, bottom: bottom + (bottom - top) * over + edge };
}

/** Draw a Paint-style shape in document coordinates. */
export function drawShape(ctx, type, x0, y0, x1, y1, options = {}) {
  const { stroke = '#000000', fill = '#ffffff', lineWidth = 2,
    outline = 'solid', fillStyle = 'none', constrain = false, opacity = 1, draft = false } = options;
  if (![x0, y0, x1, y1, lineWidth].every(Number.isFinite)) return;
  if (constrain) [x1, y1] = constrainedEnd(type, x0, y0, x1, y1);
  // An SJ brush outline needs the outline as points, so the path is traced while it is built.
  const brushOutline = outline.startsWith('sj-') && options.outlineBrush ? options.outlineBrush : null;
  const path = brushOutline ? pathTracer(ctx) : ctx;
  const left = Math.min(x0, x1), top = Math.min(y0, y1);
  const width = Math.abs(x1 - x0), height = Math.abs(y1 - y0);
  const px = x => left + x * width, py = y => top + y * height;
  const move = (x, y) => path.moveTo(px(x), py(y));
  const line = (x, y) => path.lineTo(px(x), py(y));
  const bezier = (a, b, c, d, e, f) => path.bezierCurveTo(px(a), py(b), px(c), py(d), px(e), py(f));
  const polygon = points => { points.forEach(([x, y], index) => index ? line(x, y) : move(x, y)); path.closePath(); };
  const regular = (sides, radius = 0.5, rotation = -Math.PI / 2) => {
    polygon(Array.from({ length: sides }, (_, i) => {
      const angle = rotation + i * Math.PI * 2 / sides;
      return [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius];
    }));
  };
  const star = (points, inner) => polygon(Array.from({ length: points * 2 }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / points;
    const radius = i % 2 ? inner : 0.5;
    return [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius];
  }));
  const strokePaint = shapePaint(ctx, outline, stroke, draft);
  const fillPaint = shapePaint(ctx, fillStyle, fill, draft);
  ctx.save();
  ctx.globalAlpha *= Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
  ctx.strokeStyle = strokePaint;
  ctx.fillStyle = fillPaint;
  ctx.lineWidth = Math.max(0.1, lineWidth);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  let open = false;
  switch (type) {
    case 'line':
      path.moveTo(x0, y0); path.lineTo(x1, y1); open = true; break;
    case 'curve': {
      path.moveTo(x0, y0);
      const controls = options.controlPoints;
      if (controls?.length >= 2) path.bezierCurveTo(controls[0].x, controls[0].y, controls[1].x, controls[1].y, x1, y1);
      else if (controls?.length === 1) path.quadraticCurveTo(controls[0].x, controls[0].y, x1, y1);
      else path.bezierCurveTo(x0 + (x1 - x0) / 3, y0, x0 + (x1 - x0) * 2 / 3, y1, x1, y1);
      open = true; break;
    }
    case 'oval': path.ellipse(px(0.5), py(0.5), width / 2, height / 2, 0, 0, Math.PI * 2); break;
    case 'rectangle': path.rect(left, top, width, height); break;
    case 'rounded-rectangle': {
      const radius = Math.min(width, height) * 0.18;
      path.roundRect(left, top, width, height, radius); break;
    }
    case 'polygon':
      if (options.points?.length >= 3) {
        options.points.forEach((point, index) => ctx[index ? 'lineTo' : 'moveTo'](point.x, point.y));
        path.closePath();
      } else polygon([[0.15, 0], [0.85, 0.12], [1, 0.7], [0.55, 1], [0, 0.7]]);
      break;
    case 'triangle': polygon([[0.5, 0], [1, 1], [0, 1]]); break;
    case 'right-triangle': polygon([[0, 0], [1, 1], [0, 1]]); break;
    case 'diamond': polygon([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]); break;
    case 'pentagon': regular(5); break;
    case 'hexagon': regular(6, 0.5, 0); break;
    case 'right-arrow': polygon([[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]]); break;
    case 'left-arrow': polygon([[1, 0.3], [0.4, 0.3], [0.4, 0], [0, 0.5], [0.4, 1], [0.4, 0.7], [1, 0.7]]); break;
    case 'up-arrow': polygon([[0.3, 1], [0.3, 0.4], [0, 0.4], [0.5, 0], [1, 0.4], [0.7, 0.4], [0.7, 1]]); break;
    case 'down-arrow': polygon([[0.3, 0], [0.3, 0.6], [0, 0.6], [0.5, 1], [1, 0.6], [0.7, 0.6], [0.7, 0]]); break;
    case 'star4': star(4, 0.15); break;
    case 'star5': star(5, 0.21); break;
    case 'star6': star(6, 0.25); break;
    case 'rect-callout': polygon([[0, 0], [1, 0], [1, 0.75], [0.4, 0.75], [0.2, 1], [0.25, 0.75], [0, 0.75]]); break;
    case 'oval-callout':
      move(0.3, 0.71); line(0.16, 1); line(0.47, 0.75);
      bezier(0.78, 0.78, 1, 0.61, 1, 0.38);
      bezier(1, 0.16, 0.78, 0, 0.5, 0);
      bezier(0.22, 0, 0, 0.16, 0, 0.38);
      bezier(0, 0.53, 0.12, 0.66, 0.3, 0.71); path.closePath(); break;
    case 'cloud-callout':
      move(0.2, 0.65);
      bezier(-0.03, 0.7, -0.05, 0.4, 0.08, 0.33);
      bezier(-0.01, 0.17, 0.13, 0.04, 0.3, 0.12);
      bezier(0.35, -0.04, 0.58, -0.03, 0.66, 0.1);
      bezier(0.85, 0.02, 1.02, 0.16, 0.92, 0.32);
      bezier(1.09, 0.42, 0.99, 0.66, 0.82, 0.65);
      bezier(0.75, 0.83, 0.51, 0.78, 0.45, 0.7);
      bezier(0.38, 0.81, 0.2, 0.78, 0.2, 0.65); path.closePath();
      path.moveTo(px(0.29), py(0.85)); path.ellipse(px(0.23), py(0.85), width * 0.06, height * 0.05, 0, 0, Math.PI * 2);
      path.moveTo(px(0.16), py(0.97)); path.ellipse(px(0.13), py(0.97), width * 0.03, height * 0.025, 0, 0, Math.PI * 2); break;
    case 'heart':
      move(0.5, 1);
      bezier(0.42, 0.86, 0, 0.56, 0, 0.28);
      bezier(0, -0.05, 0.35, -0.1, 0.5, 0.2);
      bezier(0.65, -0.1, 1, -0.05, 1, 0.28);
      bezier(1, 0.56, 0.58, 0.86, 0.5, 1); path.closePath(); break;
    case 'lightning': polygon([[0.4, 0], [0.9, 0], [0.57, 0.4], [1, 0.4], [0.16, 1], [0.38, 0.57], [0, 0.57]]); break;
    default:
      ctx.restore();
      throw new Error(`Unknown shape: ${type}`);
  }
  if (!open && fillStyle !== 'none') ctx.fill();
  if (brushOutline) {
    const seed = `shape:${brushOutline.id}`;
    for (const points of path.subpaths) {
      if (points.length < 2) continue;
      // A closed outline has no start, so the tapered start of pen brushes is left out.
      const stroke_ = createSjStroke(ctx, { ...brushOutline, taper: 0 }, { palette: options.brushPalette, secondaryColor: fill, color: stroke, size: Math.max(1, lineWidth), opacity: 1, seed });
      for (const [x, y] of points) stroke_.move(x, y, .5);
      stroke_.end();
    }
  } else if (outline !== 'none') ctx.stroke();
  ctx.restore();
}
