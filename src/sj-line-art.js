// Line art from a scanned drawing: paper becomes transparent and the lines stay.
// The brightness of the paper is estimated on a coarse grid, so the cost per pixel does not depend on how thick the lines are:
// every pixel is read once to average its cell, the grid gets a morphological closing by the van Herk method (three
// comparisons per cell for any window), and every pixel is read once more to compare it with the paper under it.
import { slider, choice } from './effect-params.js';

const MIN_CELL = 8;
const FAINT = 6;

// Largest value in a window of 2r+1 around every item of the line in `line`, which holds `n` items. Outside is -Infinity.
function dilateLine(line, n, r, ahead, behind) {
  const k = 2 * r + 1, length = n + 2 * r;
  for (let j = 0; j < length; j++) {
    const value = j >= r && j < r + n ? line[j - r] : -Infinity;
    ahead[j] = j % k === 0 ? value : Math.max(ahead[j - 1], value);
    behind[j] = value;
  }
  for (let j = length - 2; j >= 0; j--) if (j % k !== k - 1) behind[j] = Math.max(behind[j + 1], behind[j]);
  for (let i = 0; i < n; i++) line[i] = Math.max(behind[i], ahead[i + 2 * r]);
}

function dilate(grid, width, height, r) {
  const length = Math.max(width, height) + 2 * r, ahead = new Float32Array(length), behind = new Float32Array(length);
  const line = new Float32Array(Math.max(width, height));
  for (let y = 0; y < height; y++) {
    const row = grid.subarray(y * width, (y + 1) * width);
    dilateLine(row, width, r, ahead, behind);
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) line[y] = grid[y * width + x];
    dilateLine(line, height, r, ahead, behind);
    for (let y = 0; y < height; y++) grid[y * width + x] = line[y];
  }
}

/** Remove dark features narrower than the window of 2r+1 cells. Edges and wide shadows stay where they are. */
export function close(grid, width, height, r) {
  dilate(grid, width, height, r);
  for (let i = 0; i < grid.length; i++) grid[i] = -grid[i];
  dilate(grid, width, height, r);
  for (let i = 0; i < grid.length; i++) grid[i] = -grid[i];
}

// The mean of every cell for red, green and blue, as it looks on white paper.
function pool({ data, width, height }, cell, gw, gh) {
  const sums = [0, 1, 2].map(() => new Float32Array(gw * gh)), counts = new Float32Array(gw * gh);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / cell) * gw;
    for (let cx = 0; cx < gw; cx++) {
      const end = Math.min(width, (cx + 1) * cell);
      let r = 0, g = 0, b = 0;
      for (let at = (y * width + cx * cell) * 4, stop = (y * width + end) * 4; at < stop; at += 4) {
        const a = data[at + 3];
        if (a === 255) { r += data[at]; g += data[at + 1]; b += data[at + 2]; }
        else { const rest = 255 * (255 - a); r += (data[at] * a + rest) / 255; g += (data[at + 1] * a + rest) / 255; b += (data[at + 2] * a + rest) / 255; }
      }
      sums[0][row + cx] += r; sums[1][row + cx] += g; sums[2][row + cx] += b;
      counts[row + cx] += end - cx * cell;
    }
  }
  for (const sum of sums) for (let i = 0; i < sum.length; i++) sum[i] /= counts[i];
  return sums;
}

const median = grid => {
  const bins = new Uint32Array(256);
  for (let i = 0; i < grid.length; i++) bins[Math.max(0, Math.min(255, Math.round(grid[i])))]++;
  let seen = 0, level = 0;
  while (level < 255 && seen + bins[level] < grid.length / 2) seen += bins[level++];
  return level;
};

// Where pixel `p` of `length` lies between the centers of the cells: the two cells and the weight of the second.
function spread(length, cell, cells) {
  const first = new Int32Array(length), second = new Int32Array(length), weight = new Float32Array(length);
  for (let p = 0; p < length; p++) {
    const u = (p + .5) / cell - .5, i = Math.floor(u);
    first[p] = Math.max(0, Math.min(cells - 1, i));
    second[p] = Math.max(0, Math.min(cells - 1, i + 1));
    weight[p] = i < 0 || i >= cells - 1 ? 0 : u - i;
  }
  return { first, second, weight };
}

/**
 * Turn the paper of a scan transparent and keep the lines, in place. The brightness of the paper is found for red, green
 * and blue separately, so tinted paper and colored lines both work. `thickest` is in pixels of the picture.
 */
export function lineArt(image, { threshold, softness, even, thickest, lines }, scale = 1) {
  const { data, width, height } = image;
  const cutoff = threshold / 100, span = Math.max(1e-6, softness / 100 * (1 - cutoff));
  const widest = Math.max(1, thickest * scale), cell = Math.max(MIN_CELL, Math.round(widest / 4));
  const gw = Math.ceil(width / cell), gh = Math.ceil(height / cell);
  const paper = pool(image, cell, gw, gh);
  const reach = Math.max(1, Math.ceil((widest + cell) / (2 * cell))), flat = even / 100;
  for (const grid of paper) {
    close(grid, gw, gh, reach);
    const level = median(grid);
    for (let i = 0; i < grid.length; i++) grid[i] = level + (grid[i] - level) * flat;
  }
  const across = spread(width, cell, gw), down = spread(height, cell, gh), rows = [0, 1, 2].map(() => new Float32Array(gw));
  const black = lines === 'black', keep = 1 - cutoff;
  for (let y = 0; y < height; y++) {
    const above = down.first[y] * gw, below = down.second[y] * gw, t = down.weight[y];
    for (let c = 0; c < 3; c++) {
      const grid = paper[c], row = rows[c];
      for (let x = 0; x < gw; x++) row[x] = grid[above + x] + (grid[below + x] - grid[above + x]) * t;
    }
    const [pr, pg, pb] = rows;
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      const a = data[i + 3];
      if (!a) continue;
      const x0 = across.first[x], x1 = across.second[x], s = across.weight[x];
      const lr = pr[x0] + (pr[x1] - pr[x0]) * s, lg = pg[x0] + (pg[x1] - pg[x0]) * s, lb = pb[x0] + (pb[x1] - pb[x0]) * s;
      let r = data[i], g = data[i + 1], b = data[i + 2];
      if (a < 255) { const rest = 255 * (255 - a); r = (r * a + rest) / 255; g = (g * a + rest) / 255; b = (b * a + rest) / 255; }
      // Most pixels are paper. They are found without a division.
      if (r >= lr * keep && g >= lg * keep && b >= lb * keep) { data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; continue; }
      const nr = lr > 1 && r < lr ? r * 255 / lr : 255, ng = lg > 1 && g < lg ? g * 255 / lg : 255, nb = lb > 1 && b < lb ? b * 255 / lb : 255;
      const covered = 1 - Math.min(nr, ng, nb) / 255;
      const u = Math.min(1, Math.max(0, (covered - cutoff) / span)), share = u * u * (3 - 2 * u), alpha = Math.round(share * a);
      // A faint speck is grain that went past the threshold, not a line.
      if (alpha < FAINT) { data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; continue; }
      // The ink that, laid over white paper with this opacity, looks like the scan.
      data[i] = black ? 0 : Math.min(255, Math.max(0, Math.round(255 - (255 - nr) / share)));
      data[i + 1] = black ? 0 : Math.min(255, Math.max(0, Math.round(255 - (255 - ng) / share)));
      data[i + 2] = black ? 0 : Math.min(255, Math.max(0, Math.round(255 - (255 - nb) / share)));
      data[i + 3] = alpha;
    }
  }
}

export const LINE_ART_EFFECTS = [{
  id: 'line-art', label: 'Line art from scan', group: 'Color', icon: 'fx-line-art', newLayer: true,
  path: 'M4 20c3-1 4-5 5-8s3-6 6-7M13 5l5 5M4 20l1-4 4 3zM14 21h7M17 18v3',
  description: 'Make the paper of a scanned drawing transparent and keep the lines.',
  params: [slider('threshold', 'Threshold (%)', 0, 90, 20), slider('softness', 'Softness (%)', 0, 100, 40),
    slider('even', 'Even out paper (%)', 0, 100, 100), slider('thickest', 'Thickest line (px)', 2, 200, 20),
    choice('lines', 'Line color', [['keep', 'Keep the scan color'], ['black', 'Black']])],
  apply: lineArt,
}];
