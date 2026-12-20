// The region finder, mask painter, distance transform, line art fill and selection outline as they were before they were
// sped up. verify-fill-speed.mjs requires the current code to give the same masks, distances and outline segments.

/** Same result as the old at(): out of range or 0 is outside. */
export function matchRegionOld(data, width, height, x, y, tolerance = 0, contiguous = true, allowed = null) {
  const limit = Math.max(0, Math.min(255, tolerance)), count = width * height, seed = y * width + x;
  const aligned = data.byteOffset % 4 ? data.slice() : data, words = new Uint32Array(aligned.buffer, aligned.byteOffset, count);
  const wanted = words[seed], [red, green, blue, alpha] = data.subarray(seed * 4, seed * 4 + 4), exact = limit < 1 && alpha > 0;
  const alike = new Uint8Array(count);
  if (exact) { for (let pixel = 0; pixel < count; pixel++) alike[pixel] = words[pixel] === wanted ? 1 : 0; }
  else {
    let last = wanted, same = 1;
    for (let pixel = 0, offset = 0; pixel < count; pixel++, offset += 4) {
      if (words[pixel] !== last) {
        last = words[pixel];
        const a = data[offset + 3];
        same = Math.abs(a - alpha) <= limit && (!a && !alpha ||
          Math.abs(data[offset] - red) <= limit && Math.abs(data[offset + 1] - green) <= limit && Math.abs(data[offset + 2] - blue) <= limit) ? 1 : 0;
      }
      alike[pixel] = same;
    }
  }
  if (allowed) for (let pixel = 0; pixel < count; pixel++) if (!allowed[pixel]) alike[pixel] = 0;
  if (!contiguous) return alike;
  if (!alike[seed]) return alike.fill(0);
  floodOld(alike, 2, width, height, seed);
  for (let pixel = 0; pixel < count; pixel++) alike[pixel] >>= 1;
  return alike;
}
export function floodOld(values, value, width, height, seed) {
  const wanted = values[seed], stack = [seed];
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  while (stack.length) {
    const pixel = stack.pop();
    if (values[pixel] !== wanted) continue;
    const column = pixel % width, y = (pixel - column) / width, rowStart = pixel - column, rowEnd = rowStart + width - 1;
    let left = pixel, right = pixel;
    while (left > rowStart && values[left - 1] === wanted) left--;
    while (right < rowEnd && values[right + 1] === wanted) right++;
    values.fill(value, left, right + 1);
    if (left - rowStart < x0) x0 = left - rowStart;
    if (right - rowStart > x1) x1 = right - rowStart;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    for (let side = 0; side < 2; side++) {
      const row = side ? width : -width;
      if (side ? y === height - 1 : !y) continue;
      for (let next = left + row, end = right + row, inside = false; next <= end; next++) {
        const open = values[next] === wanted;
        if (open && !inside) stack.push(next);
        inside = open;
      }
    }
  }
  return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
export function paintMaskOld(values, mask, value, width, height) {
  let x0 = width, x1 = -1, y0 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0, pixel = y * width; x < width; x++, pixel++) {
    if (!mask[pixel] || values[pixel] === value) continue;
    values[pixel] = value;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y0 < 0) y0 = y;
    y1 = y;
  }
  return y0 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
export function chamferOld(width, height, seed) {
  const distance = new Float32Array(width * height);
  for (let p = 0; p < distance.length; p++) distance[p] = seed(p) ? 0 : 1e9;
  const relax = (p, x, y, ox, oy, cost) => { const nx = x + ox, ny = y + oy; if (nx >= 0 && ny >= 0 && nx < width && ny < height) { const d = distance[ny * width + nx] + cost; if (d < distance[p]) distance[p] = d; } };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const p = y * width + x; relax(p, x, y, -1, 0, 3); relax(p, x, y, 0, -1, 3); relax(p, x, y, -1, -1, 4); relax(p, x, y, 1, -1, 4); }
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) { const p = y * width + x; relax(p, x, y, 1, 0, 3); relax(p, x, y, 0, 1, 3); relax(p, x, y, 1, 1, 4); relax(p, x, y, -1, 1, 4); }
  return distance;
}
export function lineArtRegionOld(data, width, height, x, y, { tolerance = 0, gap = 0, expand = 0 } = {}) {
  let region = matchRegionOld(data, width, height, x, y, tolerance, true);
  if (gap > 0) {
    const alike = matchRegionOld(data, width, height, x, y, tolerance, false), reach = gap / 2 * 3;
    const walls = chamferOld(width, height, pixel => !alike[pixel]), open = new Uint8Array(width * height);
    for (let pixel = 0; pixel < open.length; pixel++) if (walls[pixel] > reach) open[pixel] = 1;
    if (open[y * width + x]) {
      const core = matchRegionOld(data, width, height, x, y, tolerance, true, open), near = chamferOld(width, height, pixel => core[pixel]);
      for (let pixel = 0; pixel < region.length; pixel++) region[pixel] = region[pixel] && near[pixel] <= reach + 3 ? 1 : 0;
    }
  }
  if (expand > 0) {
    const near = chamferOld(width, height, pixel => region[pixel]), grown = new Uint8Array(width * height);
    for (let pixel = 0; pixel < grown.length; pixel++) if (near[pixel] <= expand * 3) grown[pixel] = 1;
    region = grown;
  }
  return region;
}
/** The old maskOutline with the two paths replaced by recorders, so the segments can be compared. */
export function traceOutlineOld(mask, width, height) {
  const edge = [], area = [];
  const at = (x, y) => x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] ? 1 : 0;
  for (let y = 0; y <= height; y++) {
    for (let x = 0, start = -1; x <= width; x++) {
      const differs = x < width && at(x, y - 1) !== at(x, y);
      if (differs && start < 0) start = x;
      else if (!differs && start >= 0) { edge.push(start, y, x, y); start = -1; }
    }
    if (y === height) break;
    for (let x = 0, start = -1; x <= width; x++) {
      const inside = x < width && at(x, y);
      if (inside && start < 0) start = x;
      else if (!inside && start >= 0) { area.push(start, y, x - start, 1); start = -1; }
    }
  }
  for (let x = 0; x <= width; x++) for (let y = 0, start = -1; y <= height; y++) {
    const differs = y < height && at(x - 1, y) !== at(x, y);
    if (differs && start < 0) start = y;
    else if (!differs && start >= 0) { edge.push(x, start, x, y); start = -1; }
  }
  return { edge, area };
}
