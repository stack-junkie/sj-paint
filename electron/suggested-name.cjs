const PROJECT = require('../src/project-format.json');

const KNOWN = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'ico', 'psd', 'ora', 'paint', ...PROJECT.readableExtensions];

// Default name for a save dialog: a safe file name with its own extension swapped for the target one.
function suggestedName(value, extension) {
  if (typeof value !== 'string' || value.length > 250) throw new Error('Invalid filename.');
  let stem = value.replace(/^.*[/\\]/, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '');
  const suffix = stem.slice(stem.lastIndexOf('.') + 1).toLowerCase();
  if (stem.includes('.') && (suffix === extension || KNOWN.includes(suffix))) stem = stem.slice(0, stem.lastIndexOf('.'));
  stem = stem.replace(/[. ]+$/g, '') || 'Untitled';
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(stem)) stem = `_${stem}`;
  return `${stem}.${extension}`;
}

module.exports = { suggestedName };
