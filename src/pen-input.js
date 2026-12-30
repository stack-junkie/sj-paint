import './pen-input.css';

const key = 'sj-pen-v1';
const percent = value => Math.max(0, Math.min(100, Number(value) || 0));
const unit = value => Math.max(0, Math.min(1, Number(value) || 0));

export function readPen() {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (stored && typeof stored === 'object') return {
      response: percent(stored.response ?? 50),
      tilt: new Map(Object.entries(stored.tilt ?? {}).map(([id, amount]) => [id, percent(amount)]))
    };
  } catch { /* Use the linear response when preferences are unavailable. */ }
  return { response: 50, tilt: new Map() };
}

// Map each hardware sample independently, including coalesced samples. The existing
// brush pressure setting controls how much the mapped value changes the tip.
export function penPressure(sample, response, tilt) {
  if (sample.pointerType !== 'pen') return .5;
  const force = unit(sample.pressure) ** (2 ** ((50 - response) / 50));
  if (!tilt || !force) return force;
  const lean = unit(Math.hypot(sample.tiltX || 0, sample.tiltY || 0) / 90);
  return force + (1 - force) * lean * tilt / 100;
}

export const penMarkup = `<details class="pen-settings">
  <summary>SJ pen pressure and tilt</summary>
  <div class="pen-grid">
    <div>
      <label>Pressure response <input type="range" name="pen-response" min="0" max="100"></label>
      <div class="pen-ends"><span>Firm</span><span>Linear</span><span>Light</span></div>
      <label>Tilt boost <input type="range" name="pen-tilt" min="0" max="100"></label>
      <p class="hint pen-brush"></p>
    </div>
    <div>
      <canvas width="320" height="208" aria-label="Test pen pressure and tilt here"></canvas>
      <div class="pen-ends"><output aria-live="off">Try a stroke</output><button type="button">Clear</button></div>
    </div>
  </div>
  <p class="hint">Choose Light for a lighter touch. Tilt increases pressure for the selected SJ brush. A brush with Pen pressure at zero keeps its size.</p>
</details>`;

export function configurePen(form, settings, brush) {
  const root = form.querySelector('.pen-settings'), pad = root.querySelector('canvas'), ctx = pad.getContext('2d');
  const response = form.elements['pen-response'], tilt = form.elements['pen-tilt'];
  const output = root.querySelector('output');
  response.value = settings.response;
  tilt.value = settings.tilt.get(brush.id) ?? 0;
  function describe() {
    root.querySelector('.pen-brush').textContent = brush.label + ' · ' + tilt.value + '%';
    const strength = Number(response.value) - 50;
    response.setAttribute('aria-valuetext', strength ? Math.abs(strength) * 2 + '% ' + (strength > 0 ? 'lighter' : 'firmer') : 'Linear');
  }
  response.oninput = tilt.oninput = describe;
  describe();
  let last, pointer;
  function paint(event) {
    if (event.pointerId !== pointer) return;
    const rect = pad.getBoundingClientRect(), samples = event.getCoalescedEvents?.();
    ctx.fillStyle = '#258aca';
    for (const sample of samples?.length ? samples : [event]) {
      const force = penPressure(sample, Number(response.value), Number(tilt.value));
      const x = (sample.clientX - rect.left) * pad.width / rect.width, y = (sample.clientY - rect.top) * pad.height / rect.height;
      const radius = Math.max(1, 12 * (1 + (force * 2 - 1) * brush.pressure / 100));
      const [ox, oy, old] = last ?? [x, y, radius], steps = Math.max(1, Math.min(pad.width * 2, Math.ceil(Math.hypot(x - ox, y - oy))));
      for (let n = 1; n <= steps; n++) {
        const t = n / steps;
        ctx.beginPath(); ctx.arc(ox + (x - ox) * t, oy + (y - oy) * t, old + (radius - old) * t, 0, Math.PI * 2); ctx.fill();
      }
      last = [x, y, radius];
      output.textContent = Math.round(force * 100) + '% pressure';
    }
  }
  pad.onpointerdown = event => {
    if (pointer !== undefined || event.button !== 0) return;
    pointer = event.pointerId; pad.setPointerCapture(pointer); paint(event);
  };
  pad.onpointermove = paint;
  pad.onlostpointercapture = () => { pointer = last = undefined; };
  root.querySelector('button').onclick = () => { ctx.clearRect(0, 0, pad.width, pad.height); output.textContent = 'Try a stroke'; };
  return () => {
    settings.response = Number(response.value);
    if (Number(tilt.value)) settings.tilt.set(brush.id, Number(tilt.value));
    else settings.tilt.delete(brush.id);
    try {
      localStorage.setItem(key, JSON.stringify({ response: settings.response, tilt: Object.fromEntries(settings.tilt) }));
      return true;
    } catch { return false; }
  };
}
