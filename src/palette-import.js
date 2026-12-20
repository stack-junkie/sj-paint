import { EMPTY, color, loose, pack, parseList, slots } from './palette.js';

const utf8 = new TextDecoder();
const limit = 64 * 1024 * 1024;
const valid = (ok, error = 'Invalid or incomplete palette.') => {
  if (!ok) throw Error(error);
};
const name = s =>
  String(s || '')
    .trim()
    .slice(0, 100);
// An empty slot is null in an SJ palette file.
const values = (list, empty = false) => {
  valid(Array.isArray(list) && list.length);
  return Uint32Array.from(list, v => {
    if (empty && v === null) return EMPTY;
    if (typeof v === 'number') {
      valid(Number.isInteger(v) && v >= 0 && v <= 0xffffff);
      return v;
    }
    return color(v?.hex ?? v);
  });
};
function jsonPalette(data) {
  let rows;
  if (data?.core) {
    valid(!data.colorSpace || data.colorSpace === 'sRGB', 'Choose an sRGB palette.');
    const keys = [...new Set([...(data.coverageOrder || []), ...Object.keys(data.core)])];
    rows = keys.map(key => {
      const item = data.core[key],
        colors = values(item.ramp || [item.hex]),
        base = colors.indexOf(color(item.hex));
      valid(base !== -1, 'A base color is missing from its shade row.');
      return { name: name(key.charAt(0).toUpperCase() + key.slice(1)), colors, base };
    });
  } else if (Array.isArray(data?.rows)) {
    rows = data.rows.map(r => {
      const colors = values(r.colors, true),
        base = r.base ?? -1;
      valid(Number.isInteger(base) && base >= -1 && base < colors.length && colors[base] !== EMPTY);
      return {
        name: name(r.name),
        colors,
        base,
        ...(r.keepRow === true && { keepRow: true }),
        labels: Array.isArray(r.labels) ? r.labels.slice(0, colors.length).map(name) : [],
      };
    });
  } else {
    const list = data?.colors ?? data;
    rows = [
      loose(
        values(list),
        list.map(v => name(v?.name))
      ),
    ];
  }
  return {
    name: name(data.name),
    rows,
    metadata: data.core
      ? {
          coverage: Object.fromEntries(Object.entries(data.core).map(([k, v]) => [k, v.coveragePercent ?? null])),
          coverageOrder: data.coverageOrder ?? Object.keys(data.core),
          coveragePresetsPercent: data.coveragePresetsPercent ?? {},
          semanticTokens: data.semanticTokens ?? {},
        }
      : data.metadata,
  };
}

export function serializePalette(palette) {
  return JSON.stringify(
    { format: 'sj-palette', version: 1, name: palette.name, rows: palette.rows, metadata: palette.metadata },
    (_, value) => (value instanceof Uint32Array ? Array.from(value, v => (v === EMPTY ? null : v)) : value)
  );
}

function ase(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  valid(d.getUint32(0) === 0x41534546 && d.getUint16(4) === 1);
  const rows = [],
    decoder = new TextDecoder('utf-16be');
  let at = 12,
    group = '',
    colors = [],
    labels = [];
  function flush() {
    if (colors.length) rows.push(loose(colors, labels, group));
    colors = [];
    labels = [];
    group = '';
  }
  for (let n = d.getUint32(8); n; n--) {
    const type = d.getUint16(at),
      end = at + 6 + d.getUint32(at + 2);
    valid(end <= bytes.length);
    at += 6;
    if (type === 0xc002) flush();
    if (type === 1 || type === 0xc001) {
      const len = d.getUint16(at) * 2;
      at += 2;
      valid(len >= 2 && at + len <= end);
      const label = name(decoder.decode(bytes.subarray(at, at + len - 2)));
      at += len;
      if (type === 0xc001) {
        flush();
        group = label;
      } else {
        const mode = utf8
          .decode(bytes.subarray(at, at + 4))
          .trim()
          .toUpperCase();
        valid(mode === 'RGB' || mode === 'GRAY', 'Export the ASE swatches in RGB or grayscale.');
        const channels = [0, 1, 2].map(i => {
          const p = at + 4 + (mode === 'RGB' ? i * 4 : 0);
          valid(p + 4 <= end);
          const v = d.getFloat32(p);
          valid(v >= 0 && v <= 1);
          return Math.round(v * 255);
        });
        labels.push(label);
        colors.push(pack(...channels));
      }
    }
    at = end;
  }
  flush();
  return { rows };
}

// Inspect the central directory in memory. Read one palette entry, never unpack files to disk.
function zipEntries(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = i => d.getUint16(i, true),
    u32 = i => d.getUint32(i, true);
  let tail = bytes.length - 22;
  while (tail >= Math.max(0, bytes.length - 65557) && u32(tail) !== 0x06054b50) tail--;
  valid(tail >= 0 && u32(tail) === 0x06054b50 && u16(tail + 10) <= 4096, 'Unsupported ZIP directory.');
  let p = u32(tail + 16);
  const entries = [];
  for (let i = 0; i < u16(tail + 10); i++) {
    valid(u32(p) === 0x02014b50);
    const length = u16(p + 28),
      path = utf8.decode(bytes.subarray(p + 46, p + 46 + length));
    if (/\.(json|ase|gpl|css)$/i.test(path) && !/(__MACOSX|\/\._)/.test(path)) {
      entries.push({
        path,
        offset: u32(p + 42),
        method: u16(p + 10),
        size: u32(p + 24),
        compressed: u32(p + 20),
        crc: u32(p + 16),
        encrypted: u16(p + 8) & 1,
      });
    }
    p += 46 + length + u16(p + 30) + u16(p + 32);
  }
  valid(entries.length, 'No JSON, ASE, GPL or CSS palette found in this ZIP.');
  return entries;
}
async function unzip(bytes, file) {
  const p = file.offset,
    d = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  valid(
    !file.encrypted && file.size <= limit && [0, 8].includes(file.method) && d.getUint32(p, true) === 0x04034b50,
    'Unsupported or oversized ZIP entry.'
  );
  const start = p + 30 + d.getUint16(p + 26, true) + d.getUint16(p + 28, true);
  valid(start + file.compressed <= bytes.length);
  let out = bytes.subarray(start, start + file.compressed);
  if (file.method === 8) {
    const stream = new Blob([out]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    out = new Uint8Array(file.size);
    let n = 0;
    for await (const chunk of stream) {
      valid(n + chunk.length <= file.size);
      out.set(chunk, n);
      n += chunk.length;
    }
    valid(n === file.size);
  }
  let crc = -1;
  for (const b of out) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  valid(out.length === file.size && ~crc >>> 0 === file.crc, 'Damaged ZIP entry.');
  return out;
}
export async function importPalette(file, choose) {
  valid(file.size <= limit, 'Choose a palette file under 64 MiB.');
  let bytes = new Uint8Array(await file.arrayBuffer()),
    source = file.name,
    result;
  if (/\.zip$/i.test(source)) {
    const files = zipEntries(bytes);
    const stems = new Set(files.map(f => f.path.replace(/\.\w+$/, '').toLowerCase()));
    const index =
      stems.size === 1
        ? Math.max(
            0,
            files.findIndex(f => /\.json$/i.test(f.path))
          )
        : await choose(files.map(f => f.path));
    if (index == null) return null;
    source = files[index].path;
    bytes = await unzip(bytes, files[index]);
  }
  if (/\.ase$/i.test(source)) result = ase(bytes);
  else {
    const text = utf8.decode(bytes);
    if (/\.json$/i.test(source)) result = jsonPalette(JSON.parse(text));
    else if (/\.gpl$/i.test(source)) {
      const colors = [],
        labels = [];
      for (const line of text.split(/\r?\n/)) {
        if (!/^\s*\d/.test(line)) continue;
        const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*(.*)$/.exec(line);
        valid(match && match.slice(1, 4).every(n => n <= 255));
        colors.push(pack(...match.slice(1, 4).map(Number)));
        labels.push(name(match[4]));
      }
      result = { name: name(text.match(/^Name:\s*(.+)$/m)?.[1]), rows: [loose(colors, labels)] };
    } else if (/\.css$/i.test(source)) {
      const colors = new Map();
      for (const m of text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '').matchAll(/(?<![\w-])([\w-]+)\s*:\s*(#[\da-f]+|rgb\([^)]{0,100}\))\s*(?=[;} ]|$)/gi)) {
        const v = color(m[2]);
        if (!colors.has(v)) colors.set(v, name(m[1].replace(/^--/, '')));
      }
      result = { rows: [loose(colors.keys(), [...colors.values()])] };
    } else result = { rows: [parseList(text)] };
  }
  valid(
    slots(result.rows) || (result.rows.length === 0 && /\.json$/i.test(source) && result.name),
    'This file has no supported colors.'
  );
  return { ...result, source, name: result.name || name(file.name.replace(/\.\w+$/, '')) };
}
