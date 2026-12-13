import { pack } from './palette.js';

// Collect strips from the canvas. Exact extraction retains all eight bits per channel.
export function histogram(exact) {
  const counts = new Uint32Array(exact ? 1 << 24 : 1 << 15);
  const sums = exact ? null : new Float64Array(counts.length * 3);
  let unique = 0;
  function add(data) {
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const key = exact ? pack(r, g, b) : ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      if (!counts[key]++) unique++;
      if (sums) {
        sums[key * 3] += r;
        sums[key * 3 + 1] += g;
        sums[key * 3 + 2] += b;
      }
    }
  }
  function result(count) {
    const keys = new Uint32Array(unique);
    for (let i = 0, n = 0; i < counts.length; i++) if (counts[i]) keys[n++] = i;
    if (exact) {
      if (count < unique) keys.sort((a, b) => counts[b] - counts[a]);
      return keys.slice(0, count);
    }
    if (!unique) return keys;
    const channel = (i, c) => sums[i * 3 + c] / counts[i];
    // Max heap of divisible boxes, so large requests do not rescan every previous split.
    const heap = [],
      done = [];
    function insert(ids) {
      const low = [256, 256, 256],
        high = [-1, -1, -1],
        sum = [0, 0, 0];
      let weight = 0;
      for (const id of ids) {
        weight += counts[id];
        for (let k = 0; k < 3; k++) {
          const v = channel(id, k);
          low[k] = Math.min(low[k], v);
          high[k] = Math.max(high[k], v);
          sum[k] += sums[id * 3 + k];
        }
      }
      const ranges = high.map((h, k) => h - low[k]),
        range = Math.max(...ranges);
      const box = {
        ids,
        weight,
        axis: ranges.indexOf(range),
        score: range * Math.sqrt(weight),
        value: pack(...sum.map(v => Math.round(v / weight))),
      };
      if (ids.length === 1) {
        done.push(box);
        return;
      }
      let n = heap.length;
      while (n && heap[(n - 1) >> 1].score < box.score) {
        heap[n] = heap[(n - 1) >> 1];
        n = (n - 1) >> 1;
      }
      heap[n] = box;
    }
    insert(keys);
    while (heap.length && heap.length + done.length < count) {
      const { ids, axis, weight } = heap[0],
        last = heap.pop();
      if (heap.length) {
        let pos = 0;
        while (pos * 2 + 1 < heap.length) {
          let k = pos * 2 + 1;
          if (heap[k + 1]?.score > heap[k].score) k++;
          if (last.score >= heap[k].score) break;
          heap[pos] = heap[k];
          pos = k;
        }
        heap[pos] = last;
      }
      ids.sort((a, b) => channel(a, axis) - channel(b, axis));
      let cut = 0,
        seen = 0;
      while (cut < ids.length - 1 && seen < weight / 2) seen += counts[ids[cut++]];
      insert(ids.subarray(0, cut));
      insert(ids.subarray(cut));
    }
    return Uint32Array.from(new Set([...heap, ...done].sort((a, b) => b.weight - a.weight).map(b => b.value)));
  }
  return { add, result };
}
