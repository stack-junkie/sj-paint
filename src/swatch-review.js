import { hex, pack, total } from './palette.js';
import { detectSwatches, swatchRows } from './palette-swatches.js';

export function reviewSwatches(source, output, display, fail) {
  const scale = Math.min(1, 2048 / Math.max(source.width, source.height));
  const image = document.createElement('canvas');
  const width = image.width = Math.max(1, Math.round(source.width * scale));
  const height = image.height = Math.max(1, Math.round(source.height * scale));
  const ctx = image.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, width, height);
  const pixels = () => ctx.getImageData(0, 0, width, height).data;
  output.textContent = 'Finding swatches…';
  let worker, stopped = false;
  function show(items) {
    worker?.terminate();
    if (stopped) return;
    output.innerHTML = `<div class="pal-line pal-review">
      <strong></strong><label class="check-label"><input type="checkbox" checked>Keep rows</label>
      </div><div class="pal-map"></div>
      <p class="pal-hint">Click a swatch to exclude or restore it. Click elsewhere to add a color.</p>`;
    const map = output.querySelector('.pal-map');
    const keep = output.querySelector('input');
    const summary = output.querySelector('strong');
    map.style.width = Math.min(10000, 38 * width / height) + 'vh';
    map.append(image);
    image.setAttribute('aria-label', 'Source picture');
    const update = edited => {
      const rows = swatchRows(items, keep.checked);
      const n = total(rows);
      summary.textContent = n ? n + (n === 1 ? ' color' : ' colors') +
        (rows.length > 1 ? ' in ' + rows.length + ' rows' : '') : 'Click the picture to add colors';
      display(rows, { picture: true, edited });
    };
    keep.oninput = e => {
      e.stopPropagation();
      update();
    };
    function mark(item) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pal-match';
      button.style.left = 100 * item.x / width + '%';
      button.style.top = 100 * item.y / height + '%';
      button.style.width = 100 * item.w / width + '%';
      button.style.height = 100 * item.h / height + '%';
      if (item.circle) button.style.borderRadius = '50%';
      if (item.manual) button.classList.add('pal-point');
      if (item.original) button.textContent = '●';
      button.title = hex(item.color) + (item.original ? ' (original)' : '');
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', 'true');
      button.onclick = () => {
        if (item.manual) {
          items.splice(items.indexOf(item), 1);
          button.remove();
        } else {
          item.excluded = !item.excluded;
          button.setAttribute('aria-pressed', String(!item.excluded));
        }
        update(true);
      };
      map.append(button);
    }
    items.forEach(mark);
    image.onclick = e => {
      const rect = image.getBoundingClientRect();
      const u = (e.clientX - rect.left) / rect.width;
      const v = (e.clientY - rect.top) / rect.height;
      const [r, g, b, a] = source.getContext('2d').getImageData(Math.floor(u * source.width), Math.floor(v * source.height), 1, 1).data;
      if (!a) {
        summary.textContent = 'Transparent pixel. Pick another spot.';
        return;
      }
      const size = 14 * width / rect.width;
      const item = { x: u * width, y: v * height, w: size, h: size, color: pack(r, g, b), circle: true, manual: true };
      items.push(item);
      mark(item);
      update(true);
    };
    update();
  }
  function fallback() {
    worker?.terminate();
    if (stopped) return;
    try {
      show(detectSwatches(pixels(), width, height));
    } catch (e) {
      fail(e);
    }
  }
  try {
    worker = new Worker(new URL('./palette-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (stopped) return;
      if (data.error) {
        worker.terminate();
        fail(Error(data.error));
      } else show(data.items);
    };
    worker.onerror = e => {
      e.preventDefault();
      fallback();
    };
    const swatches = pixels();
    worker.postMessage({ swatches, width, height }, [swatches.buffer]);
  } catch {
    fallback();
  }
  return () => {
    stopped = true;
    worker?.terminate();
  };
}
