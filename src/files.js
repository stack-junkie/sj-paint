import { PAINT_LIMITS, BLEND_MODES, assertDocumentBudget, createCanvas, describeBytes } from './engine.js';
import PROJECT from './project-format.json' with { type: 'json' };
import { readPaint } from './paint-format.js';
import { readTiff, writeTiff, writeTiffAsync } from './tiff.js';
import { writeGif } from './gif.js';
import { writeBmp } from './bmp.js';
import { saveInBackground } from './save-encode.js';
import { isIco, readIco, writeIco, ICO_SIZES } from './sj-ico.js';
import { readPsd } from './sj-psd.js';
import { readOra } from './sj-ora.js';
import { normalizeResolution, readImageResolution, writeImageResolution, resolutionPixelsPerMetre } from './image-metadata.js';

// Image files, .paint files and exports share the file limit. A project's JSON text has its own, lower limit.
const MAX_BYTES = PAINT_LIMITS.maxFileBytes;
const MAX_PROJECT_TEXT = PAINT_LIMITS.maxEncodedProjectBytes;
// SVG is plain text drawn from shapes, so it keeps a smaller limit of its own. The desktop process holds the same number.
const MAX_SVG_BYTES = 64 * 1024 * 1024;
const MAX_SIDE = PAINT_LIMITS.maxDimension;
const MAX_PIXELS = PAINT_LIMITS.maxPixels;
const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', gif: 'image/gif', tiff: 'image/tiff' };

const fitsPicture = (width, height) => Number.isInteger(width) && Number.isInteger(height) && width >= 1 && height >= 1 &&
  width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_PIXELS;
function dimensions(width, height) {
  if (!fitsPicture(width, height)) {
    throw new Error(`Images must fit within ${MAX_SIDE} pixels per side and ${MAX_PIXELS.toLocaleString('en-US')} pixels in total.`);
  }
}

function filename(name, extension) {
  let stem = String(name || 'Untitled').replace(/^.*[/\\]/, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '');
  const suffix = stem.slice(stem.lastIndexOf('.') + 1).toLowerCase();
  if (stem.includes('.') && ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'ico', 'psd', 'ora', 'svg', 'paint', ...PROJECT.readableExtensions].includes(suffix)) stem = stem.slice(0, stem.lastIndexOf('.'));
  stem = stem.replace(/[. ]+$/g, '') || 'Untitled';
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(stem)) stem = `_${stem}`;
  return `${stem}.${extension}`;
}

function chooseFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    document.body.append(input);
    let done = false;
    let timer;
    const finish = (file) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(file || null);
    };
    // The cancel event is supported by current Chromium. Focus is a fallback
    // for older browsers that return without a change or cancel event.
    const onFocus = () => { timer = setTimeout(() => finish(input.files?.[0]), 1000); };
    input.addEventListener('change', () => finish(input.files?.[0]), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    window.addEventListener('focus', onFocus, { once: true });
    input.click();
  });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { name };
}

function rgbaCanvas(rgba, width, height) {
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height), 0, 0);
  return canvas;
}
// A PSD with layers opens as a layered document. One without layers opens as a picture.
function decodePsd(bytes, name, encodedBytes) {
  const fits = (width, height, count) => { try { assertDocumentBudget(width, height, count); return true; } catch { return false; } };
  const psd = readPsd(bytes, { admit: dimensions, fits, maxLayers: PAINT_LIMITS.maxLayers }), resolution = normalizeResolution(psd.resolution);
  if (!psd.layers.length) return { canvas: rgbaCanvas(psd.composite, psd.width, psd.height), name, resolution, encodedBytes };
  const layers = psd.layers.map((layer, index) => ({ ...layer, id: `psd-${index}` }));
  const canvas = createCanvas(psd.width, psd.height);
  const context = canvas.getContext('2d');
  for (const layer of layers) if (layer.visible) { context.globalAlpha = layer.opacity; context.drawImage(rgbaCanvas(layer.rgba, psd.width, psd.height), 0, 0); }
  return { canvas, name, format: PROJECT.extension, raster: true, resolution, encodedBytes,
    data: { width: psd.width, height: psd.height, resolution, background: null, layers, activeLayerId: layers.at(-1).id } };
}

// An OpenRaster file with layers opens as a layered document. One without layers, or with more than the document holds, opens
// as its merged picture. Every layer is decoded here, so a damaged file fails before the open document changes.
const isZip = bytes => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
// Pictures are decoded on a worker and drawn in strips, so that a large layer does not hold up the window.
const pause = () => new Promise(resolve => setTimeout(resolve));
function oraDecoder() {
  const worker = typeof Worker === 'function' ? new Worker(new URL('./ora-decode-worker.js', import.meta.url), { type: 'module' }) : null;
  return {
    decode: png => worker ? new Promise((resolve, reject) => {
      worker.onerror = () => reject(new Error('A picture in this OpenRaster file could not be decoded.'));
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.bitmap);
      const copy = png.slice();
      worker.postMessage({ png: copy }, [copy.buffer]);
    }) : createImageBitmap(new Blob([png], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      .catch(() => { throw new Error('A picture in this OpenRaster file could not be decoded.'); }),
    close: () => worker?.terminate(),
  };
}
async function drawInStrips(context, bitmap, x, y) {
  for (let top = 0; top < bitmap.height; top += 256) {
    const rows = Math.min(256, bitmap.height - top);
    context.drawImage(bitmap, 0, top, bitmap.width, rows, x, y + top, bitmap.width, rows);
    if (top + 256 < bitmap.height) await pause();
  }
}
async function decodeOra(bytes, name, encodedBytes, picture) {
  const fits = (width, height, count) => { try { assertDocumentBudget(width, height, count); return true; } catch { return false; } };
  const ora = await readOra(bytes, { admit: dimensions, fits, maxLayers: PAINT_LIMITS.maxLayers, maxBytes: MAX_BYTES });
  const resolution = normalizeResolution(ora.resolution), { width, height } = ora, canvases = [], decoder = oraDecoder();
  const notice = ora.notes.length ? { notice: `Opened with changes: ${ora.notes.join('; ')}.` } : {};
  try {
    if (!ora.layers.length) {
      const { png } = await ora.mergedImage(), bitmap = await decoder.decode(png);
      try {
        if (bitmap.width !== width || bitmap.height !== height) throw new Error('This OpenRaster file is damaged.');
        const canvas = createCanvas(width, height); canvases.push(canvas);
        await drawInStrips(canvas.getContext('2d'), bitmap, 0, 0);
        canvases.length = 0;
        return { canvas, name, resolution, encodedBytes, ...notice };
      } finally { bitmap.close(); }
    }
    const layers = [];
    for (let index = 0; index < ora.layers.length; index++) {
      const item = ora.layers[index], { png, width: pictureWidth, height: pictureHeight } = await ora.layerImage(index), bitmap = await decoder.decode(png);
      try {
        if (bitmap.width !== pictureWidth || bitmap.height !== pictureHeight) throw new Error('This OpenRaster file is damaged.');
        const canvas = createCanvas(width, height); canvases.push(canvas);
        await drawInStrips(canvas.getContext('2d'), bitmap, item.x, item.y);
        layers.push({ id: `ora-${index}`, name: item.name, visible: item.visible, opacity: item.opacity, blend: item.blend, lockAlpha: false, clip: false, group: item.group, canvas });
      } finally { bitmap.close(); }
    }
    // A paste wants one picture: the visible layers with their groups. Opening a document does not, and skips the cost.
    const flat = picture ? createCanvas(width, height) : undefined, context = flat?.getContext('2d');
    if (flat) for (const layer of layers) {
      const group = ora.groups.find(item => item.id === layer.group);
      if (!layer.visible || group?.visible === false) continue;
      context.globalAlpha = layer.opacity * (group?.opacity ?? 1);
      context.globalCompositeOperation = BLEND_MODES.find(([id]) => id === layer.blend)?.[2] ?? 'source-over';
      context.drawImage(layer.canvas, 0, 0);
    }
    canvases.length = 0;
    return { ...(flat ? { canvas: flat } : {}), name, format: PROJECT.extension, raster: true, resolution, encodedBytes, ...notice,
      data: { width, height, resolution, background: null, layers, groups: ora.groups, activeLayerId: layers.at(-1).id } };
  } catch (error) {
    for (const canvas of canvases) canvas.width = canvas.height = 0;
    throw error;
  } finally { decoder.close(); }
}

// With `oversize`, a picture the browser can decode but the drawing cannot hold comes back as `bitmap`, with no canvas,
// so Paste can offer a smaller size. The caller closes the bitmap.
async function decode(blob, name, { oversize = false, picture = false } = {}) {
  if (!blob.size || blob.size > MAX_BYTES) throw new Error(`Choose an image of at most ${describeBytes(MAX_BYTES)}.`);
  const bytes = new Uint8Array(await blob.arrayBuffer()), header = bytes;
  const tiffHeader = (header[0] === 73 && header[1] === 73 && [42, 43].includes(header[2]) && header[3] === 0) ||
    (header[0] === 77 && header[1] === 77 && header[2] === 0 && [42, 43].includes(header[3]));
  if (tiffHeader || /\.tiff?$/i.test(name) || /^image\/(?:x-)?tiff?(?:;|$)/i.test(blob.type)) {
    // Validate TIFF dimensions, strip expansion and supported interpretations
    // before allocating a browser canvas. Magic takes precedence over names.
    const { width, height, rgba, resolution } = await readTiff(bytes);
    const canvas = rgbaCanvas(rgba, width, height);
    return { canvas, name, format: 'tiff', resolution, encodedBytes: blob.size };
  }
  if (header[0] === 0x38 && header[1] === 0x42 && header[2] === 0x50 && header[3] === 0x53) return decodePsd(bytes, name, blob.size);
  if (isZip(bytes)) return decodeOra(bytes, name, blob.size, picture);
  if (isIco(bytes)) {
    const icon = readIco(bytes, { admit: dimensions });
    if (icon.rgba) return { canvas: rgbaCanvas(icon.rgba, icon.width, icon.height), name, resolution: normalizeResolution(), encodedBytes: blob.size };
    blob = new Blob([icon.png], { type: 'image/png' });
  }
  const resolution = readImageResolution(bytes);
  let bitmap;
  try { bitmap = await createImageBitmap(blob); }
  catch { throw new Error('This image could not be decoded. Try PNG, JPEG, WebP, BMP, ICO, PSD, ORA or supported TIFF.'); }
  let handedOver = false;
  try {
    if (oversize && !fitsPicture(bitmap.width, bitmap.height)) { handedOver = true; return { bitmap, name, resolution, encodedBytes: blob.size }; }
    dimensions(bitmap.width, bitmap.height);
    // Layers and selections are in main memory. Drawn from a canvas on the graphics card, they would be slow to read ever after.
    const canvas = createCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    return { canvas, name, resolution, encodedBytes: blob.size };
  } finally { if (!handedOver) bitmap.close(); }
}

export async function readImageFile(file, options) {
  return decode(file, file.name || 'Clipboard.png', options);
}

export function isProjectFile(name) {
  return ['paint', ...PROJECT.readableExtensions].includes(String(name).split('.').at(-1).toLowerCase());
}

async function decodeDesktopFile(result, allowProjects, options) {
  const file = new File([result.bytes], result.name);
  const decoded = await (allowProjects && isProjectFile(file.name) ? readProjectFile(file) : readImageFile(file, options));
  return { ...decoded, ...(result.target ? { target: result.target, targetFormat: result.targetFormat } : {}) };
}

export async function openImageFile({ allowProjects = false, oversize = false, picture = false } = {}) {
  if (window.paintDesktop) {
    const result = await window.paintDesktop.openImage({ allowProjects });
    return result ? decodeDesktopFile(result, allowProjects, { oversize, picture }) : null;
  }
  const projects = allowProjects ? `,.paint,${PROJECT.readableExtensions.map(extension => `.${extension}`).join(',')}` : '';
  const file = await chooseFile(`image/png,image/jpeg,image/webp,image/bmp,image/gif,image/tiff,.bmp,.tif,.tiff,.ico,.psd,.ora${projects}`);
  return file ? allowProjects && isProjectFile(file.name) ? readProjectFile(file) : readImageFile(file, { oversize, picture }) : null;
}

// The longest side each format holds. Chromium cuts a longer picture off without an error when it encodes JPEG or WebP.
// PSD: https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/
const MAX_SIDES = { jpeg: 65500, webp: 16383, psd: 30000 };
function assertFormatSize({ width, height }, format) {
  const limit = MAX_SIDES[format];
  if (Math.max(width, height) > limit) throw new Error(`A ${{ jpeg: 'JPEG', webp: 'WebP', psd: 'PSD' }[format]} picture can have up to ${limit} pixels per side. Save this one as PNG or as a project.`);
}

const QUALITY = 0.92;
function canvasBlob(canvas, type, quality = QUALITY) {
  dimensions(canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (!blob || blob.type !== type) reject(new Error(`This browser cannot encode ${type}.`));
    else if (blob.size > MAX_BYTES) reject(new Error(`The encoded image exceeds the ${describeBytes(MAX_BYTES)} file limit.`));
    else resolve(blob);
  }, type, quality));
}

export function exportBmp(canvas, { resolution } = {}) {
  dimensions(canvas.width, canvas.height);
  const { width, height } = canvas;
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return new Blob([writeBmp({ width, height, rgba }, { resolution })], { type: MIME.bmp });
}

export function exportGif(canvas) {
  dimensions(canvas.width, canvas.height);
  const { width, height } = canvas;
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return writeGif({ width, height, rgba }, MAX_BYTES);
}

export function exportTiff(canvas, options) {
  dimensions(canvas.width, canvas.height);
  const { width, height } = canvas;
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return new Blob([writeTiff({ width, height, rgba }, options)], { type: MIME.tiff });
}

export async function exportTiffAsync(canvas, options) {
  dimensions(canvas.width, canvas.height);
  const { width, height } = canvas;
  // Own one pixel snapshot before the first yield. Later canvas edits cannot
  // change this save, and the codec does not make another full-document copy.
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return new Blob([await writeTiffAsync({ width, height, rgba }, options)], { type: MIME.tiff });
}

export async function saveImageFile(canvas, format = 'png', name = 'Untitled', { target, resolution: requestedResolution } = {}) {
  dimensions(canvas.width, canvas.height);
  if (format === 'jpg') format = 'jpeg';
  if (format === 'tif') format = 'tiff';
  if (!Object.hasOwn(MIME, format)) throw new Error('Supported exports are PNG, JPEG, GIF, TIFF, WebP and BMP.');
  assertFormatSize(canvas, format);
  const resolution = normalizeResolution(requestedResolution);
  // These formats encode on a worker. The picture is captured now, before the first wait, so later edits stay out.
  const background = ['bmp', 'gif', 'tiff', 'jpeg'].includes(format) ? saveInBackground({ format, width: canvas.width, height: canvas.height, quality: QUALITY, options: { resolution } }, [canvas]) : null;
  let blob = null, bytes = null;
  if (background) bytes = await background; else blob = await canvasBlob(canvas, MIME[format]);
  if (format === 'png' || format === 'jpeg') { bytes = writeImageResolution(bytes ?? new Uint8Array(await blob.arrayBuffer()), format, resolution); blob = null; }
  const size = bytes ? bytes.length : blob.size;
  if (size > MAX_BYTES) throw new Error(`The encoded image exceeds the ${describeBytes(MAX_BYTES)} file limit.`);
  const suggestedName = filename(name, format === 'jpeg' ? 'jpg' : format);
  if (window.paintDesktop) {
    const result = await window.paintDesktop.saveImage({ bytes: bytes ?? new Uint8Array(await blob.arrayBuffer()), suggestedName, format, ...(target !== undefined ? { target } : {}) });
    return result ? { ...result, encodedBytes: size } : null;
  }
  return { ...download(blob ?? new Blob([bytes], { type: MIME[format] }), suggestedName), encodedBytes: size };
}

/** Export SVG text. SVG is export only; the app does not open it. */
export async function saveSvgFile(text, name = 'Untitled') {
  const blob = new Blob([text], { type: 'image/svg+xml' });
  if (blob.size > MAX_SVG_BYTES) throw new Error(`The SVG exceeds the ${describeBytes(MAX_SVG_BYTES)} file limit.`);
  const suggestedName = filename(name, 'svg');
  if (window.paintDesktop) return (await window.paintDesktop.exportSvg({ text, suggestedName })) || null;
  return download(blob, suggestedName);
}

/** Export an icon with one entry for each standard size up to the picture's larger side, at least 16 pixels. */
export async function saveIcoFile(canvas, name = 'Untitled') {
  dimensions(canvas.width, canvas.height);
  const side = Math.max(canvas.width, canvas.height), sizes = ICO_SIZES.filter(size => size <= Math.max(16, side)), images = [];
  for (const size of sizes) {
    const scaled = document.createElement('canvas'); scaled.width = scaled.height = size;
    const context = scaled.getContext('2d'), scale = size / side, width = canvas.width * scale, height = canvas.height * scale;
    context.imageSmoothingEnabled = scale < 1; context.imageSmoothingQuality = 'high';
    context.drawImage(canvas, (size - width) / 2, (size - height) / 2, width, height);
    images.push({ size, png: new Uint8Array(await (await canvasBlob(scaled, 'image/png')).arrayBuffer()) });
  }
  return saveExport(writeIco(images), 'ico', name);
}
/** Export the layers as a Photoshop document. */
export async function savePsdFile(doc, name = 'Untitled') {
  assertFormatSize(doc, 'psd');
  const layers = doc.layers.map(layer => ({ name: layer.name, visible: doc.layerShown(layer), opacity: doc.layerOpacity(layer), blend: layer.blend, lockAlpha: layer.lockAlpha, clip: layer.clip }));
  const bytes = await saveInBackground({ format: 'psd', width: doc.width, height: doc.height, resolution: normalizeResolution(doc.resolution), layers },
    [...doc.layers.map(layer => doc.layerCanvas(layer)), doc.composite()]);
  return saveExport(bytes, 'psd', name);
}
/** Export the layers and groups as an OpenRaster file. */
export async function saveOraFile(doc, name = 'Untitled') {
  // The merged picture is drawn in bands. The layers are captured in the same turn that it is found still to be current.
  const merged = await doc.compositeInBands();
  const layers = doc.layers.map(layer => ({ name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend, group: layer.group }));
  const groups = doc.groups.map(group => ({ id: group.id, name: group.name, visible: group.visible, opacity: group.opacity }));
  const bytes = await saveInBackground({ format: 'ora', width: doc.width, height: doc.height, resolution: normalizeResolution(doc.resolution), layers, groups },
    [...doc.layers.map(layer => doc.layerCanvas(layer)), merged]);
  return saveExport(bytes, 'ora', name);
}
/** Save a WAV recording. */
export const saveWavFile = (bytes, name = 'Recording') => saveExport(bytes, 'wav', name);
async function saveExport(bytes, format, name) {
  if (bytes.length > MAX_BYTES) throw new Error(`The exported file exceeds the ${describeBytes(MAX_BYTES)} file limit.`);
  const suggestedName = filename(name, format);
  if (window.paintDesktop) return (await window.paintDesktop.exportFile({ bytes, suggestedName, format })) || null;
  return download(new Blob([bytes], { type: { ico: 'image/x-icon', wav: 'audio/wav', ora: 'image/openraster' }[format] ?? 'image/vnd.adobe.photoshop' }), suggestedName);
}

function validateProject(data) {
  if (!data || !PROJECT.readableFormats.includes(data.format) || data.version !== PROJECT.schemaVersion) throw new Error('This is not a supported SJ Paint project.');
  dimensions(data.width, data.height);
  normalizeResolution(data.resolution);
  if ((data.background !== null && typeof data.background !== 'string') ||
      !Array.isArray(data.layers) || data.layers.length < 1 || data.layers.length > PAINT_LIMITS.maxLayers) {
    throw new Error('Invalid project background or layer count.');
  }
  assertDocumentBudget(data.width, data.height, data.layers.length);
  const ids = new Set();
  for (const layer of data.layers) {
    if (!layer || typeof layer.id !== 'string' || !layer.id || ids.has(layer.id) ||
        typeof layer.name !== 'string' || typeof layer.visible !== 'boolean' ||
        !Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1 ||
        typeof layer.png !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]*={0,2}$/.test(layer.png)) {
      throw new Error('Invalid project layer data.');
    }
    ids.add(layer.id);
    const encoded = layer.png.slice(layer.png.indexOf(',') + 1);
    // Inspect the PNG IHDR before the consumer allocates decoded layer canvases.
    if (encoded.length < 44) throw new Error('A project layer has incomplete PNG data.');
    const header = Uint8Array.from(atob(encoded.slice(0, 44)), char => char.charCodeAt(0));
    const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
    if (!pngSignature.every((value, index) => header[index] === value)) throw new Error('A project layer is not PNG data.');
    const view = new DataView(header.buffer);
    if (view.getUint32(16) !== data.width || view.getUint32(20) !== data.height) {
      throw new Error('Project layer dimensions do not match the canvas.');
    }
  }
  if (!ids.has(data.activeLayerId)) throw new Error('The active project layer is missing.');
  return data;
}

// The desktop app keeps the recent list and its paths. This side only sees ids, names and folder names.
export async function listRecentFiles() {
  try {
    const list = await window.paintDesktop?.listRecent?.();
    return Array.isArray(list) ? list.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string') : [];
  } catch { return []; }
}

// Resolves to { missing: true, name } when the file is gone, like Open for anything else.
export async function openRecentFile(id) {
  const result = await window.paintDesktop?.openRecent?.(id);
  if (!result) return null;
  return result.missing ? { missing: true, name: result.name } : decodeDesktopFile(result, true);
}

export async function openProjectFile() {
  if (window.paintDesktop) {
    const result = await window.paintDesktop.openProject();
    return result ? decodeDesktopFile(result, true) : null;
  }
  const file = await chooseFile(`.paint,${PROJECT.readableExtensions.map(extension => `.${extension}`).join(',')},application/json`);
  return file ? readProjectFile(file) : null;
}

function parseProject(text, name) {
  if (new Blob([text]).size > MAX_PROJECT_TEXT) throw new Error(`The project exceeds the ${describeBytes(MAX_PROJECT_TEXT)} file limit.`);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('The project does not contain valid JSON.'); }
  return { data: validateProject(data), name, format: PROJECT.extension, resolution: normalizeResolution(data.resolution) };
}

export async function readProjectFile(file) {
  if (!file || typeof file.text !== 'function' || !Number.isFinite(file.size) || file.size < 0) throw new Error('Choose a project file.');
  const paint = /\.paint$/i.test(file.name), limit = paint ? MAX_BYTES : MAX_PROJECT_TEXT;
  if (file.size > limit) throw new Error(`The project exceeds the ${describeBytes(limit)} file limit.`);
  if (paint) {
    const decoded = await readPaint(new Uint8Array(await file.arrayBuffer()));
    const layers = decoded.layers.map((layer, index) => ({ ...layer, id: `paint-${index}` }));
    const background = `#${decoded.background.map(value => value.toString(16).padStart(2, '0')).join('')}`;
    return { name: file.name, format: 'paint', resolution: decoded.resolution, encodedBytes: file.size, data: { ...decoded, background, layers, activeLayerId: layers.at(-1).id } };
  }
  return { ...parseProject(await file.text(), file.name), encodedBytes: file.size };
}

export async function savePaintFile(doc, name = 'Untitled', { target, resolution = doc.resolution } = {}) {
  // Capture before awaiting compression or a dialog so the saved revision and
  // pixels describe the same drawing even if the user continues editing.
  let background = [0, 0, 0, 0];
  if (/^#[\da-f]{6}([\da-f]{2})?$/i.test(doc.background)) {
    background = doc.background.slice(1).match(/../g).map(value => parseInt(value, 16));
    if (background.length === 3) background.push(255);
  } else if (doc.background !== null) {
    const swatch = document.createElement('canvas');
    swatch.width = swatch.height = 1;
    const ctx = swatch.getContext('2d');
    ctx.fillStyle = doc.background; ctx.fillRect(0, 0, 1, 1);
    background = [...ctx.getImageData(0, 0, 1, 1).data];
  }
  const layers = doc.layers.map(layer => ({ name: layer.name, visible: doc.layerShown(layer), opacity: doc.layerOpacity(layer) }));
  const data = { width: doc.width, height: doc.height, resolution: normalizeResolution(resolution), background, layers };
  const bytes = await saveInBackground({ format: 'paint', width: doc.width, height: doc.height, data }, doc.layers.map(layer => doc.layerCanvas(layer)));
  const suggestedName = filename(name, 'paint');
  const result = window.paintDesktop ? await window.paintDesktop.savePaint({ bytes, suggestedName, ...(target !== undefined ? { target } : {}) }) :
    download(new Blob([bytes], { type: 'application/octet-stream' }), suggestedName);
  return result ? { ...result, encodedBytes: bytes.length } : null;
}

// `data` is a project object, or the text of one that the document encoded itself.
export async function saveProjectFile(data, name = 'Untitled', { target } = {}) {
  if (typeof data !== 'string') validateProject(data);
  const text = typeof data === 'string' ? data : JSON.stringify({ ...data, format: PROJECT.format, version: PROJECT.schemaVersion });
  const blob = new Blob([text], { type: 'application/json' });
  if (blob.size > MAX_PROJECT_TEXT) throw new Error(`The project exceeds the ${describeBytes(MAX_PROJECT_TEXT)} file limit.`);
  const suggestedName = filename(name, PROJECT.extension);
  const result = window.paintDesktop ? await window.paintDesktop.saveProject({ text, suggestedName, ...(target !== undefined ? { target } : {}) }) : download(blob, suggestedName);
  return result ? { ...result, encodedBytes: blob.size } : null;
}

export async function copyCanvas(canvas) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Image clipboard access is unavailable in this browser.');
  // Promise-valued clipboard items preserve the initiating user gesture.
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob(canvas, 'image/png') })]);
  return true;
}

export async function pasteImage() {
  if (!navigator.clipboard?.read) throw new Error('Use the keyboard Paste command or open an image file in this browser.');
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find(value => value.startsWith('image/'));
    if (type) { const picture = await decode(await item.getType(type), 'Clipboard.png', { oversize: true, picture: true }); return picture.canvas ?? picture.bitmap; }
  }
  return null;
}

// Both adapters use the browser's existing width-fit, height-auto pagination.
// Reset screen-only root geometry and theme at the print document boundary.
const PRINT_PAGE_STYLE = '@page{margin:12mm}html,body{margin:0!important;width:auto!important;height:auto!important;overflow:visible!important;background:#fff!important;color-scheme:light!important}img{display:block;max-width:100%;height:auto}';
let printActive = false;

export async function printCanvas(canvas) {
  dimensions(canvas.width, canvas.height);
  if (printActive) throw new Error('Finish the current print operation first.');
  printActive = true;
  const desktop = window.paintDesktop;
  let page, printable, style;
  try {
    // Desktop new windows are denied, so its owned subtree is visible only in
    // print media. Browser printing owns a separate page with the same policy.
    if (!desktop) {
      page = window.open('', '_blank');
      if (!page) throw new Error('Allow a popup to print your drawing.');
      page.opener = null;
      page.document.title = 'Print drawing';
    }
    const owner = desktop ? document : page.document;
    style = owner.createElement('style');
    style.textContent = desktop ? '#paint-print-document{display:none}@media print{' + PRINT_PAGE_STYLE +
      'body>*:not(#paint-print-document){display:none!important}#paint-print-document{display:block!important}}' : PRINT_PAGE_STYLE;
    owner.head.append(style);
    const image = owner.createElement('img');
    image.alt = 'Drawing';
    image.src = canvas.toDataURL('image/png');
    if (desktop) {
      printable = owner.createElement('div');
      printable.id = 'paint-print-document';
      printable.append(image); owner.body.append(printable);
    } else owner.body.append(image);
    await image.decode();
    if (desktop) return await desktop.print();
    page.addEventListener('afterprint', () => page.close(), { once: true });
    page.print();
    return true;
  } catch (error) {
    page?.close();
    throw error;
  } finally {
    if (desktop) { printable?.remove(); style?.remove(); }
    printActive = false;
  }
}
