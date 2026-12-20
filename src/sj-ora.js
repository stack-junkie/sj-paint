// OpenRaster (.ora): a zip archive with a layer list (stack.xml) and one PNG for each layer.
// Specification: https://www.openraster.org/baseline/file-layout-spec.html and
// https://www.openraster.org/baseline/layer-stack-spec.html
// The reader treats the file as hostile. Everything is checked against the central directory before any data is inflated.
const fail = message => { throw new Error(message); };
const damaged = () => fail('This OpenRaster file is damaged.');
const MIMETYPE = 'image/openraster';
const SPEC_VERSION = '0.0.6';
const MAX_ENTRIES = 1024, MAX_XML_BYTES = 2 * 1024 * 1024, MAX_NAME_BYTES = 512, MAX_XML_DEPTH = 32, MAX_XML_ELEMENTS = 8192, MAX_ATTRIBUTES = 64;
const DEFAULT_MAX_BYTES = 1024 ** 3;

// Blend modes by the id the editor uses. svg:exclusion is not in the baseline list of the layer stack specification.
const OPS = { normal: 'svg:src-over', multiply: 'svg:multiply', screen: 'svg:screen', overlay: 'svg:overlay', darken: 'svg:darken', lighten: 'svg:lighten',
  'color-dodge': 'svg:color-dodge', 'color-burn': 'svg:color-burn', 'hard-light': 'svg:hard-light', 'soft-light': 'svg:soft-light', difference: 'svg:difference',
  exclusion: 'svg:exclusion', add: 'svg:plus', hue: 'svg:hue', saturation: 'svg:saturation', color: 'svg:color', luminosity: 'svg:luminosity' };
const BLENDS = Object.fromEntries(Object.entries(OPS).map(([id, op]) => [op, id]));

// Slice-by-8 tables: eight bytes of input for each step.
const CRC = (() => {
  const tables = Array.from({ length: 8 }, () => new Uint32Array(256));
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; tables[0][n] = c >>> 0; }
  for (let n = 0; n < 256; n++) for (let t = 1; t < 8; t++) tables[t][n] = (tables[t - 1][n] >>> 8 ^ tables[0][tables[t - 1][n] & 255]) >>> 0;
  return tables;
})();
function crcUpdate(crc, bytes, start, end) {
  const [t0, t1, t2, t3, t4, t5, t6, t7] = CRC;
  let i = start;
  for (; i + 8 <= end; i += 8) {
    const a = (crc ^ (bytes[i] | bytes[i + 1] << 8 | bytes[i + 2] << 16 | bytes[i + 3] << 24)) >>> 0;
    crc = t7[a & 255] ^ t6[a >>> 8 & 255] ^ t5[a >>> 16 & 255] ^ t4[a >>> 24] ^ t3[bytes[i + 4]] ^ t2[bytes[i + 5]] ^ t1[bytes[i + 6]] ^ t0[bytes[i + 7]];
  }
  for (; i < end; i++) crc = t0[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
  return crc;
}
export function crc32(bytes) { return (crcUpdate(0xffffffff, bytes, 0, bytes.length) ^ 0xffffffff) >>> 0; }
/** The same checksum, with a pause after every 4 MiB so a large picture does not hold up the window. */
export async function crc32Async(bytes, pause = () => new Promise(resolve => setTimeout(resolve))) {
  let crc = 0xffffffff;
  for (let at = 0; at < bytes.length; at += 4 << 20) { crc = crcUpdate(crc, bytes, at, Math.min(bytes.length, at + (4 << 20))); if (at + (4 << 20) < bytes.length) await pause(); }
  return (crc ^ 0xffffffff) >>> 0;
}

// ---- Zip reading ----

/** A name that stays inside the archive: no leading slash, drive, backslash, control character, empty, "." or ".." part. */
function safeName(name) {
  if (!name || name.length > MAX_NAME_BYTES || /[\u0000-\u001f\u007f\\]/.test(name) || name.startsWith('/')) return false;
  const parts = name.replace(/\/$/, '').split('/');
  return parts.every((part, index) => part && part !== '.' && part !== '..' && !(index === 0 && /^[A-Za-z]:/.test(part)));
}

async function inflateRaw(data, size) {
  if (typeof DecompressionStream !== 'function') fail('This computer cannot unpack OpenRaster files.');
  let at = 0;
  const input = new ReadableStream({ pull(controller) { if (at >= data.length) { controller.close(); return; } const end = Math.min(at + 65536, data.length); controller.enqueue(data.subarray(at, end)); at = end; } });
  const reader = input.pipeThrough(new DecompressionStream('deflate-raw')).getReader(), out = new Uint8Array(size);
  let written = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > size - written) damaged();
      out.set(value, written); written += value.byteLength;
    }
  } catch (error) { await reader.cancel().catch(() => {}); if (error.message === 'This OpenRaster file is damaged.') throw error; damaged(); }
  finally { reader.releaseLock(); }
  if (written !== size) damaged();
  return out;
}

/**
 * Read the directory of a zip archive. Returns `{ names, has(name), extract(name, limit) }`. `extract` resolves to the
 * unpacked bytes, checked against the size and CRC in the directory. Zip64, encryption and overlapping entries are refused.
 */
export function readZip(bytes, { maxBytes = DEFAULT_MAX_BYTES, maxEntries = MAX_ENTRIES } = {}) {
  const notZip = () => fail('This is not an OpenRaster file.');
  if (bytes.length < 22) notZip();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let at = bytes.length - 22, stop = Math.max(0, bytes.length - 22 - 0xffff); at >= stop; at--) if (view.getUint32(at, true) === 0x06054b50) { end = at; break; }
  if (end < 0) notZip();
  const disk = view.getUint16(end + 4, true), startDisk = view.getUint16(end + 6, true), onDisk = view.getUint16(end + 8, true), count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true), offset = view.getUint32(end + 16, true), commentLength = view.getUint16(end + 20, true);
  if (disk || startDisk || onDisk !== count || end + 22 + commentLength > bytes.length) damaged();
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) fail('Zip64 OpenRaster files are not supported.');
  if (count > maxEntries) fail(`This OpenRaster file holds more than ${maxEntries} entries.`);
  if (offset + size > end) damaged();
  const entries = new Map(), decoder = new TextDecoder('utf-8', { fatal: true });
  let at = offset, declared = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > offset + size || view.getUint32(at, true) !== 0x02014b50) damaged();
    const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true), crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true), unpacked = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true), extraLength = view.getUint16(at + 30, true), commentLength2 = view.getUint16(at + 32, true), local = view.getUint32(at + 42, true);
    const next = at + 46 + nameLength + extraLength + commentLength2;
    if (next > offset + size) damaged();
    if (packed === 0xffffffff || unpacked === 0xffffffff || local === 0xffffffff) fail('Zip64 OpenRaster files are not supported.');
    let name;
    try { name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)); } catch { damaged(); }
    if (!safeName(name)) fail('This OpenRaster file has an unsafe file name.');
    if (entries.has(name)) fail('This OpenRaster file lists the same file twice.');
    declared += unpacked;
    if (declared > maxBytes) fail('This OpenRaster file unpacks to more than the file size limit.');
    if (!name.endsWith('/')) entries.set(name, { name, flags, method, crc, packed, unpacked, local });
    at = next;
  }
  // Each entry must lie before the directory and must not share bytes with another one.
  const spans = [];
  for (const entry of entries.values()) {
    if (entry.local + 30 > offset || view.getUint32(entry.local, true) !== 0x04034b50) damaged();
    const start = entry.local + 30 + view.getUint16(entry.local + 26, true) + view.getUint16(entry.local + 28, true);
    entry.start = start; entry.end = start + entry.packed;
    if (entry.end > offset) damaged();
    spans.push(entry);
  }
  spans.sort((a, b) => a.local - b.local);
  for (let i = 1; i < spans.length; i++) if (spans[i].local < spans[i - 1].end) fail('This OpenRaster file has overlapping entries.');
  return {
    names: [...entries.keys()],
    has: name => entries.has(name),
    size: name => entries.get(name)?.unpacked,
    async extract(name, limit = maxBytes) {
      const entry = entries.get(name);
      if (!entry) damaged();
      if (entry.flags & 1 || entry.flags & 0x40) fail('This OpenRaster file is encrypted.');
      if (entry.unpacked > limit) fail('This OpenRaster file holds a part that is larger than its limit.');
      const data = bytes.subarray(entry.start, entry.end);
      let out;
      if (entry.method === 0) { if (entry.packed !== entry.unpacked) damaged(); out = data; }
      else if (entry.method === 8) out = await inflateRaw(data, entry.unpacked);
      else fail('This OpenRaster file uses a compression method that is not supported.');
      if (await crc32Async(out) !== entry.crc) damaged();
      return out;
    },
  };
}

// ---- Zip writing ----

const utf8 = text => new TextEncoder().encode(text);
/** Write a zip archive of `files` ({ name, data }), stored without compression, in the given order. */
export function writeZip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBytes = utf8(name), crc = crc32(data);
    if (data.length > 0xffffffff || offset > 0xffffffff) fail('The OpenRaster file is too large for a zip archive.');
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true); header.setUint16(4, 20, true); header.setUint16(6, 0x0800, true); header.setUint16(8, 0, true);
    header.setUint16(10, 0, true); header.setUint16(12, 0x21, true); header.setUint32(14, crc, true); header.setUint32(18, data.length, true); header.setUint32(22, data.length, true);
    header.setUint16(26, nameBytes.length, true); header.setUint16(28, 0, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true); entry.setUint16(10, 0, true);
    entry.setUint16(12, 0, true); entry.setUint16(14, 0x21, true); entry.setUint32(16, crc, true); entry.setUint32(20, data.length, true); entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true); entry.setUint32(42, offset, true);
    locals.push(new Uint8Array(header.buffer), nameBytes, data);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = central.reduce((sum, part) => sum + part.length, 0);
  const tail = new DataView(new ArrayBuffer(22));
  tail.setUint32(0, 0x06054b50, true); tail.setUint16(8, files.length, true); tail.setUint16(10, files.length, true); tail.setUint32(12, directory, true); tail.setUint32(16, offset, true);
  const parts = [...locals, ...central, new Uint8Array(tail.buffer)], out = new Uint8Array(offset + directory + 22);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

// ---- XML ----

/**
 * A small strict XML reader for stack.xml. It accepts elements, attributes, comments and the XML declaration. Document type
 * declarations, entity declarations, CDATA and processing instructions are refused, and only the five predefined entities
 * and numeric character references are expanded.
 */
export function parseXml(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let at = 0, root = null, elements = 0;
  const stack = [], name = /[A-Za-z_][\w.:-]*/y, attribute = /\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y, close = /\s*(\/?)>/y;
  const bad = () => fail('The OpenRaster layer list is not valid XML.');
  const known = /&(?:#x([0-9a-fA-F]{1,6})|#([0-9]{1,7})|(lt|gt|amp|quot|apos));/g;
  const decode = value => {
    if (value.replace(known, '').includes('&')) fail('The OpenRaster layer list uses an XML entity that is not allowed.');
    return value.replace(known, (_, hex, decimal, named) => {
      if (named) return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[named];
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      if (code > 0x10ffff || (code >= 0xd800 && code < 0xe000) || (code < 0x20 && ![9, 10, 13].includes(code)) || code === 0xfffe || code === 0xffff) bad();
      return String.fromCodePoint(code);
    });
  };
  if (text.startsWith('<?xml')) { const stop = text.indexOf('?>'); if (stop < 0) bad(); at = stop + 2; }
  while (at < text.length) {
    const open = text.indexOf('<', at);
    const between = text.slice(at, open < 0 ? text.length : open);
    if ((stack.length === 0 && between.trim()) || (open < 0 && stack.length)) bad();
    if (open < 0) break;
    if (text.startsWith('<!--', open)) { const stop = text.indexOf('-->', open + 4); if (stop < 0) bad(); at = stop + 3; continue; }
    if (text[open + 1] === '!' || text[open + 1] === '?') fail('The OpenRaster layer list uses XML that is not allowed.');
    if (text[open + 1] === '/') {
      const stop = text.indexOf('>', open); if (stop < 0 || !stack.length) bad();
      if (text.slice(open + 2, stop).trim() !== stack.pop().name) bad();
      at = stop + 1; continue;
    }
    name.lastIndex = open + 1;
    const found = name.exec(text); if (!found) bad();
    if (++elements > MAX_XML_ELEMENTS) fail('The OpenRaster layer list is too large.');
    const element = { name: found[0], attributes: Object.create(null), children: [] };
    at = name.lastIndex;
    for (let count = 0; ; count++) {
      attribute.lastIndex = at;
      const attr = attribute.exec(text);
      if (!attr) break;
      if (count >= MAX_ATTRIBUTES || attr[1] in element.attributes) bad();
      element.attributes[attr[1]] = decode(attr[2] ?? attr[3]); at = attribute.lastIndex;
    }
    close.lastIndex = at;
    const ending = close.exec(text); if (!ending || ending.index !== at) bad();
    at = close.lastIndex;
    if (stack.length) stack.at(-1).children.push(element);
    else if (root) bad();
    else root = element;
    if (!ending[1]) { if (stack.length >= MAX_XML_DEPTH) fail('The OpenRaster layer list is nested too deeply.'); stack.push(element); }
  }
  if (!root || stack.length) bad();
  return root;
}

/** Text safe for an XML attribute: characters XML 1.0 forbids are dropped. */
const xmlText = value => String(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');
const number = value => String(Number(Math.max(0, Math.min(1, value)).toFixed(6)));

// ---- Writing ----

/** What an OpenRaster file cannot keep of these layers, groups and background, as sentences for a list. Empty when it keeps everything. */
export function oraLosses(layers, background = null, groups = []) {
  const count = (test) => layers.filter(test).length, plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const losses = [], masks = count(layer => layer.mask), clipped = count(layer => layer.clip), locked = count(layer => layer.lockAlpha), exclusion = count(layer => layer.blend === 'exclusion');
  if (masks) losses.push(`${plural(masks, 'layer mask is', 'layer masks are')} applied to the layer pixels and then removed.`);
  if (clipped) losses.push(`Clipping on ${plural(clipped, 'layer is', 'layers are')} not kept. Other programs show ${clipped === 1 ? 'it' : 'them'} unclipped.`);
  if (locked) losses.push(`Alpha lock on ${plural(locked, 'layer is', 'layers are')} not kept.`);
  if (exclusion) losses.push(`The Exclusion blend mode on ${plural(exclusion, 'layer is', 'layers are')} not in the OpenRaster specification. Other programs may show ${exclusion === 1 ? 'it' : 'them'} as Normal.`);
  // Here the opacity of a group applies to each of its layers. An OpenRaster group that is not opaque is blended as one picture.
  const faded = groups.filter(group => group.opacity < 1 && ((inside) => inside.length > 1 || inside.some(layer => layer.blend !== 'normal'))(layers.filter(layer => layer.group === group.id))).length;
  if (faded) losses.push(`Other programs may blend ${faded === 1 ? 'a group that is not fully opaque' : `${faded} groups that are not fully opaque`} differently.`);
  if ([...layers, ...groups].some(row => row.tag)) losses.push('Color tags on layers and groups are not kept.');
  if (background !== null) losses.push('The background color is not a layer. Other programs open the layers over nothing; only the merged image shows it.');
  return losses;
}

/** Size of the thumbnail: as large as possible within 256 by 256, never enlarged, the shape of the picture. */
export function thumbnailSize(width, height) {
  const scale = Math.min(1, 256 / width, 256 / height);
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/**
 * Encode a document. `layers` are bottom first, each `{ name, visible, opacity, blend, group, png }` where `png` holds the
 * bytes of a picture the size of the document. `groups` are `{ id, name, visible, opacity }`; the layers of a group are
 * neighbours. `merged` and `thumbnail` are PNG bytes.
 */
export function writeOra({ width, height, resolution, groups = [], layers, merged, thumbnail }) {
  const attributes = [`version="${SPEC_VERSION}"`, `w="${width}"`, `h="${height}"`];
  if (resolution?.xDpi && resolution?.yDpi) attributes.push(`xres="${Math.max(1, Math.round(resolution.xDpi))}"`, `yres="${Math.max(1, Math.round(resolution.yDpi))}"`);
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', `<image ${attributes.join(' ')}>`, ' <stack>'];
  const layerTag = (layer, index, indent) => `${indent}<layer name="${xmlText(layer.name)}" src="data/layer${index}.png" visibility="${layer.visible ? 'visible' : 'hidden'}" opacity="${number(layer.opacity)}" composite-op="${OPS[layer.blend] ?? OPS.normal}" x="0" y="0"/>`;
  const order = layers.map((layer, index) => index).reverse();
  for (let at = 0; at < order.length;) {
    const layer = layers[order[at]];
    if (layer.group == null) { lines.push(layerTag(layer, order[at], '  ')); at++; continue; }
    const group = groups.find(item => item.id === layer.group);
    if (!group) fail('A layer belongs to a group that does not exist.');
    lines.push(`  <stack name="${xmlText(group.name)}" visibility="${group.visible ? 'visible' : 'hidden'}" opacity="${number(group.opacity)}" isolation="auto">`);
    for (; at < order.length && layers[order[at]].group === layer.group; at++) lines.push(layerTag(layers[order[at]], order[at], '   '));
    lines.push('  </stack>');
  }
  lines.push(' </stack>', '</image>', '');
  return writeZip([
    { name: 'mimetype', data: utf8(MIMETYPE) },
    { name: 'stack.xml', data: utf8(lines.join('\n')) },
    ...layers.map((layer, index) => ({ name: `data/layer${index}.png`, data: layer.png })),
    { name: 'mergedimage.png', data: merged },
    { name: 'Thumbnails/thumbnail.png', data: thumbnail },
  ]);
}

// ---- Reading ----

function pngSize(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || !signature.every((value, index) => bytes[index] === value) || String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') fail('A layer of this OpenRaster file is not a PNG picture.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
}
const integer = (value, fallback, limit = 0x7fffffff) => {
  if (value === undefined) return fallback;
  if (!/^[+-]?\d{1,10}$/.test(value) || Math.abs(Number(value)) > limit) fail('The OpenRaster layer list has a number that is out of range.');
  return Number(value);
};
const fraction = value => {
  if (value === undefined) return 1;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value))) fail('The OpenRaster layer list has an opacity that is not a number.');
  return Math.max(0, Math.min(1, Number(value)));
};
const visibility = value => {
  if (value === undefined || value === 'visible') return true;
  if (value === 'hidden') return false;
  return fail('The OpenRaster layer list has a visibility that is neither visible nor hidden.');
};

/**
 * Decode an OpenRaster file without touching any picture data. `admit(width, height)` may throw and is called for the
 * document and for every layer picture. Returns `{ width, height, resolution, notes, layers, groups, layerImage, mergedImage }`.
 * Layers are bottom first, each `{ name, visible, opacity, blend, x, y, group }`. `layers` is empty when the file has none,
 * has more than `maxLayers`, or `fits(width, height, count)` is false; the merged image is then the picture.
 * Groups are only the stacks directly under the root. A stack deeper down is folded into its layers.
 */
export async function readOra(bytes, { admit = () => {}, fits = () => true, maxLayers = Infinity, maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const zip = readZip(bytes, { maxBytes });
  if (!zip.has('mimetype') || !zip.has('stack.xml')) fail('This is not an OpenRaster file.');
  if (zip.size('mimetype') > 64 || new TextDecoder().decode(await zip.extract('mimetype', 64)) !== MIMETYPE) fail('This is not an OpenRaster file.');
  if (zip.size('stack.xml') > MAX_XML_BYTES) fail('The OpenRaster layer list is too large.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await zip.extract('stack.xml', MAX_XML_BYTES)); } catch (error) { if (/OpenRaster/.test(error.message)) throw error; damaged(); }
  const image = parseXml(text);
  if (image.name !== 'image') fail('The OpenRaster layer list does not start with an image.');
  const dimension = value => /^\d{1,9}$/.test(value ?? '') ? Number(value) : fail('The OpenRaster file has no valid picture size.');
  const width = dimension(image.attributes.w), height = dimension(image.attributes.h);
  admit(width, height);
  const dpi = key => /^\d{1,6}$/.test(image.attributes[key] ?? '') && Number(image.attributes[key]) >= 1 ? Number(image.attributes[key]) : null;
  const resolution = dpi('xres') !== null && dpi('yres') !== null ? { xDpi: dpi('xres'), yDpi: dpi('yres') } : null;
  const top = image.children.find(child => child.name === 'stack');
  if (!top) fail('The OpenRaster layer list has no layers.');

  const items = [], groups = [], changed = { ops: new Set(), faded: false, isolated: false, stackOps: false };
  const walk = (stack, depth, group, folded) => {
    for (const child of [...stack.children].reverse()) {
      if (child.name === 'layer') {
        const src = child.attributes.src;
        if (!src || !safeName(src) || src.endsWith('/')) fail('The OpenRaster layer list names a layer picture it cannot use.');
        const op = child.attributes['composite-op'] ?? 'svg:src-over';
        if (!(op in BLENDS)) changed.ops.add(op);
        items.push({ name: (child.attributes.name || '').slice(0, 255) || `Layer ${items.length + 1}`, visible: visibility(child.attributes.visibility) && folded.visible,
          opacity: fraction(child.attributes.opacity) * folded.opacity, blend: BLENDS[op] ?? 'normal', x: integer(child.attributes.x, 0), y: integer(child.attributes.y, 0), group, src });
      } else if (child.name === 'stack') {
        const visible = visibility(child.attributes.visibility), opacity = fraction(child.attributes.opacity), first = items.length;
        const stackOp = child.attributes['composite-op'] ?? 'svg:src-over';
        if (stackOp !== 'svg:src-over' && child.attributes.isolation !== 'auto') changed.stackOps = true;
        if (depth === 0) {
          const next = { id: `ora-group-${groups.length}`, name: (child.attributes.name || '').slice(0, 255) || `Group ${groups.length + 1}`, visible, opacity };
          const before = items.length;
          groups.push(next);
          walk(child, depth + 1, next.id, { visible: true, opacity: 1 });
          if (items.length === before) groups.pop();
        } else {
          walk(child, depth + 1, group, { visible: folded.visible && visible, opacity: folded.opacity * opacity });
          if (opacity < 1 && items.length - first > 1) changed.faded = true;
        }
        // Layers here blend with everything below them, also from inside a group.
        if (child.attributes.isolation !== 'auto' && ((depth === 0 && opacity < 1 && items.length - first > 1) || items.slice(first).some(item => item.blend !== 'normal'))) changed.isolated = true;
      }
    }
  };
  walk(top, 0, null, { visible: true, opacity: 1 });
  const layered = items.length > 0 && items.length <= maxLayers && fits(width, height, items.length);
  // What reads differently from the file, for one message after opening.
  const notes = [];
  if (items.length > 0 && !layered) notes.push('it has more layers than this document can hold, so it opened as one picture');
  if (layered && changed.ops.size) notes.push(`${changed.ops.size === 1 ? 'a blend mode' : `${changed.ops.size} blend modes`} this editor does not have read as Normal`);
  if (layered && changed.faded) notes.push('the opacity of nested stacks was applied to their layers one by one');
  if (layered && changed.isolated) notes.push('groups that were blended as one picture now blend layer by layer');
  if (layered && changed.stackOps) notes.push('blend modes on stacks were dropped');
  let extracted = 0;
  const fetch = async name => {
    if (!zip.has(name)) fail('This OpenRaster file lacks a picture its layer list names.');
    if (!/\.png$/i.test(name)) fail('A layer of this OpenRaster file is not a PNG picture.');
    extracted += zip.size(name);
    if (extracted > maxBytes) fail('This OpenRaster file unpacks to more than the file size limit.');
    return zip.extract(name);
  };
  if (layered) for (const item of items) { if (!zip.has(item.src)) fail('This OpenRaster file lacks a picture its layer list names.'); if (!/\.png$/i.test(item.src)) fail('A layer of this OpenRaster file is not a PNG picture.'); }
  else if (!zip.has('mergedimage.png')) fail('This OpenRaster file has no layers and no merged picture.');
  return {
    width, height, resolution, notes,
    layers: layered ? items.map(({ src, ...item }) => item) : [],
    groups: layered ? groups : [],
    /** The PNG bytes of layer `index`, with the size its header gives. */
    async layerImage(index) {
      const png = await fetch(items[index].src), [pictureWidth, pictureHeight] = pngSize(png);
      admit(pictureWidth, pictureHeight);
      return { png, width: pictureWidth, height: pictureHeight };
    },
    async mergedImage() {
      const png = await fetch('mergedimage.png'), [pictureWidth, pictureHeight] = pngSize(png);
      if (pictureWidth !== width || pictureHeight !== height) damaged();
      return { png, width: pictureWidth, height: pictureHeight };
    },
  };
}
