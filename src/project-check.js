import { normalizeResolution } from './image-metadata.js';
import PROJECT from './project-format.json' with { type: 'json' };

const PNG_START = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];

/** Check a PNG in a project by its text and its header, without decoding the picture. */
function checkPng(url, width, height) {
  if (typeof url !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]*={0,2}$/.test(url)) throw new Error('Invalid project layer data.');
  const start = url.indexOf(',') + 1, encoded = url.slice(start, start + 44);
  if (encoded.length < 44) throw new Error('A project layer has incomplete PNG data.');
  const header = Uint8Array.from(atob(encoded), char => char.charCodeAt(0)), view = new DataView(header.buffer);
  if (!PNG_START.every((value, index) => header[index] === value)) throw new Error('A project layer is not PNG data.');
  if (view.getUint32(16) !== width || view.getUint32(20) !== height) throw new Error('Project layer dimensions do not match the canvas.');
}

/** Throws unless this is a complete project. Used on a project that was read and on every one that will be written. */
export function checkProject(data) {
  if (!data || !PROJECT.readableFormats.includes(data.format) || data.version !== PROJECT.schemaVersion) throw new Error('This is not a supported SJ Paint project.');
  normalizeResolution(data.resolution);
  if ((data.background !== null && typeof data.background !== 'string') ||
      !Array.isArray(data.layers) || data.layers.length < 1 || data.layers.length > PROJECT.limits.maxLayers) {
    throw new Error('Invalid project background or layer count.');
  }
  const ids = new Set();
  for (const layer of data.layers) {
    if (!layer || typeof layer.id !== 'string' || !layer.id || ids.has(layer.id) ||
        typeof layer.name !== 'string' || typeof layer.visible !== 'boolean' ||
        !Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1) {
      throw new Error('Invalid project layer data.');
    }
    ids.add(layer.id);
    checkPng(layer.png, data.width, data.height);
    if (layer.mask !== undefined) checkPng(layer.mask, data.width, data.height);
  }
  if (!ids.has(data.activeLayerId)) throw new Error('The active project layer is missing.');
}
