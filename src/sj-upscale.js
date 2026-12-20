// AI upscale, an SJ Paint tool. The main process owns inference; the document owns the edit.
import { memoryError } from './canvas-memory.js';
import { ensureAiReady, withAiUi, aiValue } from './ai-setup.js';

const FEATURE = 'swin2sr-x2';
const toPng = canvas => new Promise((resolve, reject) => canvas.toBlob(async blob => blob ? resolve(new Uint8Array(await blob.arrayBuffer())) : reject(memoryError()), 'image/png'));
const isBlank = canvas => { const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < data.length; i += 4) if (data[i]) return false; return true; };
/** The factors this picture may use, given the worker limits and the document limit. */
export function upscaleFactors(doc, bounds) {
  return bounds.factors.filter(factor => doc.width * doc.height <= bounds.maxPixels[factor] && Math.max(doc.width, doc.height) <= bounds.maxSide && doc.fitsSize(doc.width * factor, doc.height * factor));
}

export const aiUpscale = doc => withAiUi(() => run(doc));
async function run(doc) {
  const bridge = window.paintDesktop;
  if (!bridge?.localAiStatus || !bridge.localAiUpscale || !bridge.localAiCancel) throw new Error('AI upscale requires the desktop application.');
  if (doc.selection) throw new Error('Finish or cancel the selection before upscaling the picture.');
  if (!await ensureAiReady([FEATURE])) return;
  const bounds = aiValue(await bridge.localAiStatus()).upscale?.bounds;
  if (!Array.isArray(bounds?.factors) || !bounds.maxPixels || !Number.isSafeInteger(bounds.maxSide) || !Number.isSafeInteger(bounds.maxPngBytes)) throw new Error('The local worker returned invalid input limits.');
  const factors = upscaleFactors(doc, bounds);
  if (!factors.length) {
    const limit = Math.max(...bounds.factors.map(factor => bounds.maxPixels[factor]));
    throw new Error(`AI upscale works on pictures of up to ${limit.toLocaleString()} pixels whose result fits the document limit. This picture is ${doc.width} x ${doc.height}.`);
  }
  const target = doc.captureEditTarget();
  const panel = document.createElement('dialog');
  panel.className = 'ai-dialog sj-upscale-dialog'; panel.setAttribute('aria-labelledby', 'sj-upscale-title');
  panel.innerHTML = `<form><h2 id="sj-upscale-title">AI upscale <span class="sj-badge">SJ</span></h2><p>Makes the whole picture larger and redraws detail with a local model. The picture stays on this computer.</p><label>Size<select name="factor">${bounds.factors.map(factor => `<option value="${factor}" ${factors.includes(factor) ? '' : 'disabled'}>${factor}x: ${doc.width * factor} x ${doc.height * factor}${factors.includes(factor) ? '' : ' (too large)'}</option>`).join('')}</select></label><progress aria-label="AI upscale progress" hidden></progress><p role="status"></p><footer><button type="button" data-cancel>Cancel</button><button type="submit" class="accent">Upscale</button></footer></form>`;
  const select = panel.querySelector('select'), status = panel.querySelector('[role="status"]'), progress = panel.querySelector('progress'), start = panel.querySelector('[type="submit"]');
  select.value = String(factors[0]);
  let cancelled = false, activeId = null, stop;
  const stopped = new Promise(resolve => { stop = resolve; });
  const cancel = () => { cancelled = true; status.textContent = 'Canceling…'; start.disabled = true; stop({ cancelled: true }); };
  panel.querySelector('[data-cancel]').onclick = cancel;
  panel.oncancel = event => { event.preventDefault(); cancel(); };
  const changed = () => { if (!doc.matchesEditTarget(target)) cancel(); };
  doc.addEventListener('change', changed);
  const chosen = new Promise(resolve => { panel.querySelector('form').onsubmit = event => { event.preventDefault(); resolve(Number(select.value)); }; });
  document.body.append(panel); panel.showModal();
  try {
    const factor = await Promise.race([chosen, stopped.then(() => 0)]);
    if (!factor || cancelled) return;
    start.disabled = select.disabled = true; progress.hidden = false; progress.max = doc.layers.length; progress.value = 0;
    const width = doc.width * factor, height = doc.height * factor, canvases = [];
    for (const [index, layer] of doc.layers.entries()) {
      status.textContent = `Upscaling layer ${index + 1} of ${doc.layers.length}. This can take a while.`;
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      if (!isBlank(layer.canvas)) {
        const png = await toPng(layer.canvas);
        if (png.length > bounds.maxPngBytes) throw new Error('The encoded layer exceeds the local worker limit.');
        if (cancelled) return;
        activeId = crypto.randomUUID();
        const pending = bridge.localAiUpscale({ id: activeId, png, width: doc.width, height: doc.height, factor });
        const first = await Promise.race([pending.then(value => ({ value })), stopped]);
        if (first.cancelled) {
          const result = await bridge.localAiCancel({ id: activeId });
          if (!result?.ok && result?.error?.code !== 'NOT_FOUND') aiValue(result);
          await pending; activeId = null; return;
        }
        activeId = null;
        const result = aiValue(first.value);
        if (result.width !== width || result.height !== height || !(result.png instanceof Uint8Array)) throw new Error('The local worker returned an invalid image.');
        const bitmap = await createImageBitmap(new Blob([result.png], { type: 'image/png' }));
        try {
          if (bitmap.width !== width || bitmap.height !== height) throw new Error('The local worker returned an invalid image.');
          canvas.getContext('2d').drawImage(bitmap, 0, 0);
        } finally { bitmap.close(); }
      }
      canvases.push(canvas); progress.value = index + 1;
    }
    if (cancelled) return;
    doc.resizeWithLayers(target, width, height, canvases, 'AI upscale');
    return { width, height, factor };
  } finally {
    doc.removeEventListener('change', changed);
    panel.close(); panel.remove();
  }
}
