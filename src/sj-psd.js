// Photoshop documents: write and read 8-bit RGB PSD files with flat pixel layers.
const BLEND_KEYS = { normal: 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', darken: 'dark', lighten: 'lite', 'color-dodge': 'div ', 'color-burn': 'idiv',
  'hard-light': 'hLit', 'soft-light': 'sLit', difference: 'diff', exclusion: 'smud', add: 'lddg', hue: 'hue ', saturation: 'sat ', color: 'colr', luminosity: 'lum ' };
const BLEND_IDS = Object.fromEntries(Object.entries(BLEND_KEYS).map(([id, key]) => [key, id]));
const fail = message => { throw new Error(message); };

class Writer {
  constructor() { this.chunks = []; this.length = 0; }
  bytes(data) { this.chunks.push(data); this.length += data.length; }
  u8(...values) { this.bytes(Uint8Array.from(values)); }
  u16(value) { this.u8(value >> 8 & 255, value & 255); }
  u32(value) { this.u8(value >>> 24, value >> 16 & 255, value >> 8 & 255, value & 255); }
  ascii(text) { this.bytes(Uint8Array.from(text, char => char.charCodeAt(0))); }
  result() { const out = new Uint8Array(this.length); let at = 0; for (const chunk of this.chunks) { out.set(chunk, at); at += chunk.length; } return out; }
}
/** PackBits, the run length coding PSD uses for each row of a channel. Writes into `out` from `at` and returns the new end. */
function packRow(row, out, at) {
  const n = row.length;
  for (let i = 0; i < n;) {
    let run = 1;
    while (i + run < n && run < 128 && row[i + run] === row[i]) run++;
    if (run >= 3 || (run === 2 && (i + 2 >= n))) { out[at++] = 257 - run; out[at++] = row[i]; i += run; continue; }
    const start = i;
    while (i < n && i - start < 128) {
      if (i + 2 < n && row[i] === row[i + 1] && row[i] === row[i + 2]) break;
      i++;
    }
    out[at++] = i - start - 1; for (let j = start; j < i; j++) out[at++] = row[j];
  }
  return at;
}
export function packBits(row) {
  const out = new Uint8Array(row.length + (row.length >> 7) + 2);
  return out.slice(0, packRow(row, out, 0));
}
function unpackBits(source, at, end, target, offset, count) {
  const stop = offset + count;
  while (offset < stop && at < end) {
    const header = source[at++];
    if (header < 128) { const length = header + 1; if (at + length > end || offset + length > stop) fail('The PSD has damaged compressed data.'); target.set(source.subarray(at, at + length), offset); at += length; offset += length; }
    else if (header > 128) { const length = 257 - header; if (at >= end || offset + length > stop) fail('The PSD has damaged compressed data.'); target.fill(source[at++], offset, offset + length); offset += length; }
  }
  if (offset !== stop) fail('The PSD has damaged compressed data.');
}
// One channel of a width by height block, run length coded: the row sizes, then the rows. `scratch` holds the worst case.
function encodeChannel(rgba, stride, left, top, width, height, channel, scratch) {
  const row = new Uint8Array(width), sizes = new Uint16Array(height);
  const need = height * (width + (width >> 7) + 2);
  if (scratch.buffer.length < need) scratch.buffer = new Uint8Array(need);
  const out = scratch.buffer;
  let at = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0, from = ((top + y) * stride + left) * 4 + channel; x < width; x++, from += 4) row[x] = rgba[from];
    const end = packRow(row, out, at);
    sizes[y] = end - at; at = end;
  }
  return { sizes, data: out.slice(0, at) };
}
function sizesTable(sizes) {
  const table = new Uint8Array(sizes.length * 2);
  for (let y = 0; y < sizes.length; y++) { table[y * 2] = sizes[y] >> 8; table[y * 2 + 1] = sizes[y] & 255; }
  return table;
}
function writeChannel(writer, { sizes, data }) { writer.bytes(sizesTable(sizes)); writer.bytes(data); }
const channelBytes = ({ sizes, data }) => sizes.length * 2 + data.length;

/**
 * Encode a document. `layers` are bottom first, each `{ name, visible, opacity, blend, lockAlpha, clip, rgba }`
 * with straight alpha RGBA the size of the document. `composite` is the flattened RGBA picture.
 */
export function writePsd({ width, height, resolution, layers, composite }) {
  const writer = new Writer();
  writer.ascii('8BPS'); writer.u16(1); writer.u8(0, 0, 0, 0, 0, 0); writer.u16(4); writer.u32(height); writer.u32(width); writer.u16(8); writer.u16(3);
  writer.u32(0);
  if (resolution?.xDpi && resolution?.yDpi) {
    writer.u32(28); writer.ascii('8BIM'); writer.u16(1005); writer.u16(0); writer.u32(16);
    for (const dpi of [resolution.xDpi, resolution.yDpi]) { writer.u32(Math.round(dpi * 65536)); writer.u16(1); writer.u16(1); }
  } else writer.u32(0);

  const scratch = { buffer: new Uint8Array(0) };
  const records = layers.map(layer => {
    let left = width, top = height, right = 0, bottom = 0;
    const alpha = layer.rgba;
    for (let y = 0, at = 3; y < height; y++) {
      let first = -1, last = -1;
      for (let x = 0; x < width; x++, at += 4) if (alpha[at]) { if (first < 0) first = x; last = x; }
      if (first >= 0) { if (first < left) left = first; if (last >= right) right = last + 1; if (y < top) top = y; bottom = y + 1; }
    }
    if (right <= left) left = top = right = bottom = 0;
    // Channel order in a layer record: transparency, then red, green and blue.
    const channels = [[-1, 3], [0, 0], [1, 1], [2, 2]].map(([id, index]) => ({ id, rows: encodeChannel(layer.rgba, width, left, top, right - left, bottom - top, index, scratch) }));
    return { layer, left, top, right, bottom, channels };
  });
  const info = new Writer();
  // A negative count says the first alpha channel of the flattened picture holds its transparency.
  info.u16(-records.length & 0xffff);
  for (const { layer, left, top, right, bottom, channels } of records) {
    info.u32(top); info.u32(left); info.u32(bottom); info.u32(right); info.u16(4);
    for (const channel of channels) { info.u16(channel.id & 0xffff); info.u32(2 + channelBytes(channel.rows)); }
    info.ascii('8BIM'); info.ascii(BLEND_KEYS[layer.blend] ?? 'norm');
    info.u8(Math.round(Math.max(0, Math.min(1, layer.opacity)) * 255), layer.clip ? 1 : 0, (layer.lockAlpha ? 1 : 0) | (layer.visible ? 0 : 2) | 8, 0);
    const name = String(layer.name), legacy = Uint8Array.from([...name].slice(0, 255), char => char.codePointAt(0) < 128 ? char.codePointAt(0) : 63);
    const extra = new Writer();
    extra.u32(0); extra.u32(0);
    extra.u8(legacy.length); extra.bytes(legacy); while (extra.length % 4) extra.u8(0);
    const units = []; for (let i = 0; i < name.length; i++) units.push(name.charCodeAt(i));
    if (units.length % 2) units.push(0);
    extra.ascii('8BIM'); extra.ascii('luni'); extra.u32(4 + units.length * 2); extra.u32(name.length); for (const unit of units) extra.u16(unit);
    info.u32(extra.length); info.bytes(extra.result());
  }
  for (const { channels } of records) for (const channel of channels) { info.u16(1); writeChannel(info, channel.rows); }
  if (info.length % 2) info.u8(0);
  writer.u32(info.length + 8); writer.u32(info.length); writer.bytes(info.result()); writer.u32(0);

  writer.u16(1);
  const planes = [0, 1, 2, 3].map(channel => encodeChannel(composite, width, 0, 0, width, height, channel, scratch));
  for (const { sizes } of planes) writer.bytes(sizesTable(sizes));
  for (const { data } of planes) writer.bytes(data);
  return writer.result();
}

class Reader {
  constructor(bytes) { this.bytes = bytes; this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.at = 0; }
  need(count) { if (count < 0 || this.at + count > this.bytes.length) fail('The PSD ends before its data does.'); }
  u8() { this.need(1); return this.bytes[this.at++]; }
  u16() { this.need(2); this.at += 2; return this.view.getUint16(this.at - 2); }
  i16() { this.need(2); this.at += 2; return this.view.getInt16(this.at - 2); }
  u32() { this.need(4); this.at += 4; return this.view.getUint32(this.at - 4); }
  i32() { this.need(4); this.at += 4; return this.view.getInt32(this.at - 4); }
  ascii(count) { this.need(count); let text = ''; for (let i = 0; i < count; i++) text += String.fromCharCode(this.bytes[this.at++]); return text; }
  skip(count) { this.need(count); this.at += count; }
}
// Decode one channel into `target` (one byte per pixel), from `reader.at` up to `end`.
function readChannel(reader, end, width, height, target) {
  if (!width || !height) return;
  const compression = reader.u16();
  if (compression === 0) { reader.need(width * height); if (reader.at + width * height > end) fail('The PSD has damaged layer data.'); target.set(reader.bytes.subarray(reader.at, reader.at + width * height)); return; }
  if (compression !== 1) fail('This PSD uses ZIP compressed layers, which are not supported.');
  const sizes = []; for (let y = 0; y < height; y++) sizes.push(reader.u16());
  let at = reader.at;
  for (let y = 0; y < height; y++) { if (at + sizes[y] > end) fail('The PSD has damaged compressed data.'); unpackBits(reader.bytes, at, at + sizes[y], target, y * width, width); at += sizes[y]; }
}

/**
 * Decode a PSD. `admit(width, height)` is called before pixel buffers are allocated and may throw.
 * Returns `{ width, height, resolution, layers, composite }`. Layers are bottom first and document sized.
 * `layers` is empty when the file has none, has more than `maxLayers`, or `fits(width, height, count)` is false.
 * `composite` is the flattened picture stored in the file.
 */
export function readPsd(bytes, { admit = () => {}, fits = () => true, maxLayers = Infinity } = {}) {
  const reader = new Reader(bytes);
  if (reader.ascii(4) !== '8BPS') fail('This is not a PSD file.');
  if (reader.u16() !== 1) fail('Large document format (PSB) files are not supported.');
  reader.skip(6);
  const channelCount = reader.u16(), height = reader.u32(), width = reader.u32(), depth = reader.u16(), mode = reader.u16();
  if (depth !== 8 || mode !== 3 || channelCount < 3) fail('Only 8-bit RGB PSD files are supported.');
  if (!width || !height) fail('The PSD has no pixels.');
  admit(width, height);
  reader.skip(reader.u32());
  let resolution = null;
  const resourcesLength = reader.u32(), resourcesEnd = reader.at + resourcesLength;
  reader.need(resourcesLength);
  while (reader.at + 12 <= resourcesEnd && reader.ascii(4) === '8BIM') {
    const id = reader.u16(), nameLength = reader.u8(); reader.skip(nameLength + (nameLength % 2 ? 0 : 1));
    const size = reader.u32(), next = reader.at + size + size % 2;
    if (id === 1005 && size >= 16) {
      const x = reader.u32() / 65536, xUnit = reader.u16(); reader.skip(2); const y = reader.u32() / 65536, yUnit = reader.u16();
      // Unit 1 is pixels per inch and 2 is pixels per centimetre.
      const dpi = (value, unit) => Math.round((unit === 2 ? value * 2.54 : value) * 1000) / 1000;
      if (x > 0 && y > 0) resolution = { xDpi: dpi(x, xUnit), yDpi: dpi(y, yUnit) };
    }
    if (next > resourcesEnd) break;
    reader.at = next;
  }
  reader.at = resourcesEnd;
  const sectionLength = reader.u32(), sectionEnd = reader.at + sectionLength;
  reader.need(sectionLength);
  let layers = [];
  if (sectionLength >= 4) {
    const infoLength = reader.u32(), infoEnd = reader.at + infoLength;
    if (infoLength >= 2) {
      if (infoEnd > sectionEnd) fail('The PSD has damaged layer data.');
      const count = Math.abs(reader.i16()), records = [];
      for (let i = 0; i < count; i++) {
        const top = reader.i32(), left = reader.i32(), bottom = reader.i32(), right = reader.i32(), channels = [];
        for (let n = reader.u16(); n > 0; n--) channels.push({ id: reader.i16(), length: reader.u32() });
        if (reader.ascii(4) !== '8BIM') fail('The PSD has damaged layer data.');
        const key = reader.ascii(4), opacity = Math.round(reader.u8() / 2.55) / 100, clip = reader.u8() === 1, flags = reader.u8(); reader.skip(1);
        const extraEnd = reader.u32() + reader.at; reader.need(extraEnd - reader.at);
        reader.skip(reader.u32()); reader.skip(reader.u32());
        const nameLength = reader.u8(); let name = reader.ascii(nameLength); reader.skip((4 - (nameLength + 1) % 4) % 4);
        let divider = 0;
        while (reader.at + 12 <= extraEnd) {
          const signature = reader.ascii(4);
          if (signature !== '8BIM' && signature !== '8B64') { reader.at -= 3; continue; }
          const tag = reader.ascii(4), length = reader.u32(), next = Math.min(extraEnd, reader.at + length + length % 2);
          if (tag === 'luni' && length >= 4) { const size = Math.min(reader.u32(), (next - reader.at) >> 1); name = ''; for (let j = 0; j < size; j++) name += String.fromCharCode(reader.u16()); name = name.replace(/\0+$/, ''); }
          else if (tag === 'lsct' && length >= 4) divider = reader.u32();
          reader.at = next;
        }
        reader.at = extraEnd;
        records.push({ top, left, bottom, right, channels, name, opacity, clip, visible: !(flags & 2), lockAlpha: Boolean(flags & 1), blend: BLEND_IDS[key] ?? 'normal', divider });
      }
      // Groups are flattened: a hidden or faded group hides or fades the layers inside it.
      const groups = [];
      for (const record of [...records].reverse()) {
        if (record.divider === 1 || record.divider === 2) groups.push({ visible: record.visible, opacity: record.opacity });
        else if (record.divider === 3) groups.pop();
        else { record.visible &&= groups.every(group => group.visible); record.opacity *= groups.reduce((product, group) => product * group.opacity, 1); }
      }
      const pixelLayers = records.filter(record => !record.divider);
      const keep = pixelLayers.length > 0 && pixelLayers.length <= maxLayers && fits(width, height, pixelLayers.length);
      for (const record of records) {
        const w = Math.max(0, record.right - record.left), h = Math.max(0, record.bottom - record.top);
        const usable = keep && !record.divider && w > 0 && h > 0 && w * h <= 0x7fffffff;
        const planes = {};
        for (const channel of record.channels) {
          const end = reader.at + channel.length; reader.need(channel.length);
          if (usable && channel.id >= -1 && channel.id <= 2) { planes[channel.id] = new Uint8Array(w * h); readChannel(reader, end, w, h, planes[channel.id]); }
          reader.at = end;
        }
        if (!keep || record.divider) continue;
        const rgba = new Uint8Array(width * height * 4);
        if (usable) for (let y = Math.max(0, -record.top); y < h && record.top + y < height; y++) for (let x = Math.max(0, -record.left); x < w && record.left + x < width; x++) {
          const from = y * w + x, to = ((record.top + y) * width + record.left + x) * 4;
          rgba[to] = planes[0]?.[from] ?? 0; rgba[to + 1] = planes[1]?.[from] ?? 0; rgba[to + 2] = planes[2]?.[from] ?? 0; rgba[to + 3] = planes[-1] ? planes[-1][from] : 255;
        }
        layers.push({ name: record.name || `Layer ${layers.length + 1}`, visible: record.visible, opacity: record.opacity, blend: record.blend, lockAlpha: record.lockAlpha, clip: record.clip, rgba });
      }
    }
  }
  reader.at = sectionEnd;
  const composite = new Uint8Array(width * height * 4), compression = reader.u16(), planes = Math.min(channelCount, 4), size = width * height;
  if (compression !== 0 && compression !== 1) fail('This PSD uses a compression method that is not supported.');
  const plane = new Uint8Array(size);
  let sizes = null, at = reader.at;
  if (compression === 1) { sizes = []; for (let i = 0; i < channelCount * height; i++) sizes.push(reader.u16()); at = reader.at; }
  for (let channel = 0; channel < planes; channel++) {
    if (compression === 0) { reader.at = at; reader.need(size); plane.set(reader.bytes.subarray(at, at + size)); at += size; }
    else for (let y = 0; y < height; y++) { const length = sizes[channel * height + y]; reader.at = at; reader.need(length); unpackBits(reader.bytes, at, at + length, plane, y * width, width); at += length; }
    for (let i = 0; i < size; i++) composite[i * 4 + channel] = plane[i];
  }
  // Without layers a fourth channel is a saved selection, not transparency.
  if (planes < 4 || !layers.length) for (let i = 3; i < composite.length; i += 4) composite[i] = 255;
  return { width, height, resolution, layers, composite };
}
