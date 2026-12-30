import { bindPreview } from './preview-navigation.js';
import { errorMessage } from './canvas-memory.js';
import { renderEffect, BAND_PIXELS } from './effect-render.js';
import { createCanvas } from './engine.js';
import { isLarge } from './stroke-surfaces.js';

const previous = new Map();
const blend = { name: 'effectMix', label: 'Effect opacity', min: 0, max: 100, value: 100, unit: '%' };

function control(p, esc) {
  const label = esc(p.label) + (p.unit ? ' (' + esc(p.unit) + ')' : '');
  if (p.type === 'color') return `<label>${label}<input type="color" name="${p.name}" value="${p.value}"></label>`;
  if (p.type === 'check') return `<label class="fx-check"><input type="checkbox" name="${p.name}"${p.value ? ' checked' : ''}>${label}</label>`;
  if (p.options) return `<label>${label}<select name="${p.name}">${p.options.map(([value,title]) =>
    `<option value="${value}"${value === p.value ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select></label>`;
  const attrs = `min="${p.min}" max="${p.max}" value="${p.value}"`;
  return `<label>${label}<span class="fx-slider"><input type="range" name="${p.name}" ${attrs}><input type="number" data-for="${p.name}" ${attrs} required aria-label="${esc(p.label)} value"></span></label>`;
}

function scaledMask(mask, stride, { x: left, y: top, w, h }, pw, ph) {
  if (!mask || (w === pw && h === ph && mask.length === w * h)) return mask;
  const small = new Uint8Array(pw * ph);
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++)
    small[y*pw+x] = mask[(top + Math.floor((y+.5)*h/ph))*stride + left + Math.floor((x+.5)*w/pw)];
  return small;
}

export async function showEffect(fx, { doc, dialog, toast, esc }, applied) {
  if (!doc.layerShown(doc.activeLayer)) return toast('Show the active layer and its group before applying a filter.');
  if (doc.maskEditing) return toast('Finish editing the layer mask before applying a filter.');
  if (fx.newLayer && doc.selection) return toast('Finish the selection before adding a layer.');
  const target = doc.captureEditTarget();
  const canvas = target.selectionCanvas ?? target.canvas;
  const { width, height } = canvas;
  const previewScale = (w, h) => Math.min(1, 576 / w, 448 / h);
  let scale = previewScale(width, height);
  const pw = Math.max(1, Math.round(width * scale)), ph = Math.max(1, Math.round(height * scale));
  let mask = scaledMask(target.mask, width, { x: 0, y: 0, w: width, h: height }, pw, ph);
  const lockAlpha = !fx.newLayer && target.layer.lockAlpha;
  const hasStrength = fx.params.some(p => p.min === 0 && p.max === 100 && /^(Amount|Strength|Opacity)/.test(p.label));
  const params = hasStrength || fx.newLayer ? fx.params : [...fx.params, blend];
  const name = target.selection ? 'selection' : 'active layer';
  const pending = dialog(fx.label, `
    <p class="fx-target">${fx.description ? esc(fx.description) + ' ' : ''}${fx.newLayer ? 'Adds a layer above the ' + name + '. The pixels of the ' + name + ' are not changed.' : 'Changes the ' + name + '.'}${lockAlpha ? ' Alpha is locked.' : ''}${fx.id === 'color-to-alpha' && doc.background !== null ? ' The document background will show through transparent pixels.' : ''}</p>
    <div class="fx-preview">
      <figure><canvas id="fx-before" width="${pw}" height="${ph}"></canvas><figcaption>Before</figcaption></figure>
      <figure><canvas id="fx-after" width="${pw}" height="${ph}"></canvas><figcaption>After</figcaption></figure>
    </div>
    <div class="fx-controls">${params.map(p => control(p, esc)).join('')}</div>
    <div class="fx-options">
      <button type="button" id="fx-reset">Reset</button>
      ${previous.has(fx.id) ? '<button type="button" id="fx-last">Use last settings</button>' : ''}
      ${fx.newLayer ? '<label class="fx-check"><input type="checkbox" name="hideOriginal" checked>Hide the original</label>' : ''}
      ${target.selection || fx.newLayer ? '' : '<label class="fx-check"><input type="checkbox" name="copyLayer">Apply to a copy and hide the original</label>'}
    </div>`, 'Apply');
  const form = document.querySelector('#dialog form');
  const field = key => form.elements.namedItem(key);
  // In main memory like the picture, which would otherwise all be sent to the graphics card for this.
  const before = form.querySelector('#fx-before').getContext('2d', { willReadFrequently: true });
  // Thin lines would drop out of a quick reduction, and the preview has to show them.
  if (fx.newLayer) before.imageSmoothingQuality = 'high';
  before.drawImage(canvas, 0, 0, pw, ph);
  let base = before.getImageData(0, 0, pw, ph);
  const after = form.querySelector('#fx-after').getContext('2d');
  const submit = form.querySelector('[type=submit]');
  const status = document.createElement('span');
  status.className = 'fx-status';
  status.setAttribute('role', 'status');
  form.querySelector('footer').prepend(status);
  function hasPaint(context, w, h) {
    const rows = Math.max(1, Math.floor(2 ** 20 / w));
    for (let y = 0; y < h; y += rows) {
      const { data } = context.getImageData(0, y, w, Math.min(rows, h - y));
      for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
    }
    return false;
  }
  const painted = hasPaint(before, pw, ph) || (scale < 1 && hasPaint(canvas.getContext('2d'), width, height));
  if (!painted) {
    const note = document.createElement('p');
    note.className = 'fx-empty';
    note.setAttribute('role', 'status');
    note.textContent = 'This ' + (target.selection ? 'selection' : 'layer') + ' has no paint yet. Choose a layer with paint in the Layers panel.';
    form.querySelector('.fx-preview').before(note);
    submit.disabled = true;
  }
  function read() {
    return Object.fromEntries(params.map(p => {
      const el = field(p.name);
      return [p.name, p.type === 'check' ? el.checked : el.type === 'range' ? el.valueAsNumber : el.value];
    }));
  }
  let frame, worker, busy = false;
  const sample = field('from') ?? field('background');
  const center = field('cx') && field('cy');
  const local = ['blur','motion-blur','pixelate','outline','shadow','edges','emboss','coloring-book','noise','line-art','brightness'].includes(fx.id)
    || ['Texture','Retouch','Artistic'].includes(fx.group)
    || (['Color','Tone'].includes(fx.group) && !['auto-levels','equalize','reduce-colors'].includes(fx.id));
  function crop(region, displayScale) {
    const { x, y, w, h } = region;
    scale = displayScale >= 1 && w * h <= 1024 * 1024 ? 1 : previewScale(w, h);
    const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale));
    for (const surface of [before.canvas, after.canvas]) {
      if (surface.width !== sw) surface.width = sw;
      if (surface.height !== sh) surface.height = sh;
    }
    before.clearRect(0, 0, sw, sh);
    if (fx.newLayer) before.imageSmoothingQuality = 'high';
    before.drawImage(canvas, x, y, w, h, 0, 0, sw, sh);
    base = before.getImageData(0, 0, sw, sh);
    mask = scaledMask(target.mask, width, region, sw, sh);
    draw();
  }
  function pick(u, v) {
    if (busy) return;
    if (center) return restore({ ...read(), cx: Math.round(u * 100), cy: Math.round(v * 100) });
    const pixel = canvas.getContext('2d').getImageData(Math.floor(u*width), Math.floor(v*height), 1, 1).data;
    if (!pixel[3]) { status.textContent = 'Choose a pixel with paint.'; return; }
    status.textContent = '';
    sample.value = '#' + Array.from(pixel.slice(0,3), x => x.toString(16).padStart(2,'0')).join('');
    draw();
  }
  const disposePreview = bindPreview(form.querySelector('.fx-preview'), {
    width, height, crop: local && !center && scale < 1 ? crop : null,
    pick: center || sample ? pick : null,
    hint: sample ? 'Click Before to sample a color. Drag to pan.' : center ? 'Click Before to set the center. Drag to pan.' : undefined
  });
  function draw() {
    const values = read();
    const image = renderEffect(fx, base, { values, mix: values.effectMix ?? 100, mask, lockAlpha }, scale);
    after.putImageData(image, 0, 0);
  }
  function queue() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  form.oninput = e => {
    const t = e.target;
    if (t.dataset.for && t.validity.valid) field(t.dataset.for).value = t.value;
    if (t.type === 'range') form.querySelector(`[data-for="${t.name}"]`).value = t.value;
    queue();
  };
  form.onchange = queue;
  function restore(values) {
    for (const p of params) {
      const el = field(p.name), value = values?.[p.name] ?? p.value;
      if (p.type === 'check') el.checked = value;
      else el.value = value;
      if (el.type === 'range') form.querySelector(`[data-for="${p.name}"]`).value = value;
    }
    draw();
  }
  form.querySelector('#fx-reset').onclick = () => restore();
  if (previous.has(fx.id)) form.querySelector('#fx-last').onclick = () => restore(previous.get(fx.id));
  function working(active) {
    busy = active;
    for (const control of form.querySelectorAll('button:not(#dialog-cancel),input,select')) control.disabled = active;
    form.setAttribute('aria-busy', String(active));
    status.textContent = active ? 'Applying filter…' : '';
    if (active) form.querySelector('#dialog-cancel').focus();
  }
  function fail(error) {
    worker?.terminate();
    worker = null;
    working(false);
    status.textContent = errorMessage(error);
  }
  const finish = form.onsubmit;
  form.onsubmit = async event => {
    event.preventDefault();
    if (!painted || busy) return;
    const values = read(), asCopy = field('copyLayer')?.checked, hideOriginal = field('hideOriginal')?.checked;
    const settings = { values, mix: values.effectMix ?? 100, mask: target.mask, lockAlpha };
    function commit(image, known) {
      if (!form.isConnected || !form.closest('dialog[open]')) return;
      if (fx.newLayer) doc.addLayerFromImage(target, fx.label, image, { hideOriginal });
      else doc.applyEffect(target, fx.label, image, asCopy, known);
      previous.set(fx.id, values);
      applied?.(fx, values, asCopy);
      finish(event);
    }
    try {
      if (!doc.matchesEditTarget(target)) throw new Error('The drawing changed. Reopen the filter.');
      if (width * height <= 65536) return commit(renderEffect(fx, doc.editableImage(), settings));
      working(true);
      // The bitmap shares the pixels of the canvas, so reading them is left to the worker.
      const bitmap = await createImageBitmap(canvas);
      if (!form.isConnected || !form.closest('dialog[open]')) return bitmap.close();
      // The canvas of a new layer gets its memory now, while the worker runs, and not when the first band arrives.
      const layer = fx.newLayer ? createCanvas(width, height) : null;
      worker = new Worker(new URL('./effect-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = async ({ data }) => {
        try {
          if (data.error) throw new Error(data.error);
          if (fx.newLayer) {
            // The result comes in bands of rows, each put on the canvas as it arrives.
            layer.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(data.pixels, width, data.rows), 0, data.y);
            if (data.last) commit(layer);
            return;
          }
          const { image, changed, pixels } = data;
          let made;
          if (isLarge(image) && changed && changed.width * changed.height * 2 > width * height && !target.selection && !asCopy) {
            // Putting all of a large result on a canvas at once would freeze the window, so it goes in bands. The dialog stays open meanwhile.
            made = createCanvas(width, height);
            const ctx = made.getContext('2d', { willReadFrequently: true }), rows = Math.max(1, Math.floor(BAND_PIXELS / width));
            for (let y = 0; y < height; y += rows) {
              await new Promise(resolve => setTimeout(resolve));
              if (!form.isConnected || !form.closest('dialog[open]')) return;
              ctx.putImageData(image, 0, 0, 0, y, width, Math.min(rows, height - y));
            }
            await new Promise(resolve => setTimeout(resolve));
          }
          commit(image, { changed, pixels, made });
        } catch (error) { fail(error); }
      };
      worker.onerror = event => { event.preventDefault(); fail(new Error('Could not run the filter.')); };
      worker.onmessageerror = () => fail(new Error('Could not read the filter result.'));
      worker.postMessage({ id: fx.id, bitmap, settings }, [bitmap]);
    } catch (error) { fail(error); }
  };
  const first = form.querySelector('.fx-controls input, .fx-controls select');
  first?.focus({preventScroll:true});
  try { draw(); await pending; }
  finally { disposePreview(); cancelAnimationFrame(frame); worker?.terminate(); }
}
