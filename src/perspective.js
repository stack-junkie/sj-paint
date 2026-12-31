const palette = ['#0078d4', '#e16b20', '#158553'];
const defaults = [[0.5, 0.42], [0.1, 0.45], [0.9, 0.45], [0.5, 0.1]];

export function readGuides(value) {
  if (value == null) return null;
  const points = value.points;
  if (!Array.isArray(points) || !points.length || points.length > 3 || typeof value.snap !== 'boolean' ||
      points.some(p => !Array.isArray(p) || p.length !== 2 || p.some(n => !Number.isFinite(n) || n < 0 || n > 1)))
    throw new Error('Invalid perspective guides.');
  return Object.freeze({ snap: value.snap, points: Object.freeze(points.map(p => Object.freeze([...p]))) });
}

const positions = doc => doc.guides?.points.map(([x, y]) => [x * doc.width, y * doc.height]) ?? [];
// Pick the closest direction once, then let the stroke travel either way along it.
export function constrainStroke(doc, start, zoom) {
  if (!doc.guides?.snap) return null;
  const axes = positions(doc).map(([x, y]) => [x - start[0], y - start[1]])
    .filter(([x, y]) => Math.hypot(x, y) > .001)
    .map(([x, y]) => [x / Math.hypot(x, y), y / Math.hypot(x, y)]);
  if (!axes.length) return null;
  let axis;
  return ([x, y]) => {
    const dx = x - start[0], dy = y - start[1], projection = ([a, b]) => dx * a + dy * b;
    if (!axis && Math.hypot(dx, dy) * zoom < 2) return start;
    axis ??= axes.reduce((best, v) => Math.abs(projection(v)) > Math.abs(projection(best)) ? v : best);
    const length = projection(axis);
    return [start[0] + axis[0] * length, start[1] + axis[1] * length];
  };
}

export function perspective({ doc, dialog, stage, point, zoom, changed, safe, available }) {
  let moving;
  const buttons = palette.map((color, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vanishing-point';
    button.style.background = color;
    button.hidden = true;
    button.textContent = String(i + 1);
    button.title = 'Vanishing point ' + (i + 1) + '. Drag or use arrow keys to move.';
    button.setAttribute('aria-label', button.title);
    stage.append(button);
    button.onpointerdown = e => {
      if (!available() || moving || e.button !== 0) return;
      e.stopPropagation();
      button.setPointerCapture(e.pointerId);
      moving = { id: e.pointerId, i, guides: doc.guides, at: doc.guides.points[i] };
    };
    button.onpointermove = e => {
      if (moving?.id !== e.pointerId) return;
      const [x, y] = point(e);
      moving.at = [clamp(x / doc.width), clamp(y / doc.height)];
      changed();
    };
    button.onpointerup = safe(e => {
      if (moving?.id !== e.pointerId) return;
      const { guides, at } = moving;
      moving = null;
      if (doc.guides === guides) place(i, at);
    });
    button.onlostpointercapture = () => { moving = null; changed(); };
    button.onkeydown = safe(e => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!delta || !available()) return;
      e.preventDefault(); e.stopPropagation();
      const [x, y] = doc.guides.points[i], step = e.shiftKey ? 10 : 1;
      place(i, [clamp(x + delta[0] * step / doc.width), clamp(y + delta[1] * step / doc.height)]);
    });
    return button;
  });
  const clamp = n => Math.min(1, Math.max(0, n));
  function place(i, at) {
    doc.setGuides({ ...doc.guides, points: doc.guides.points.map((p, n) => n === i ? at : p) });
  }
  async function open() {
    const count = doc.guides?.points.length ?? 2;
    const answer = await dialog('Perspective guides', `
      <label>Vanishing points<select name="points">${[1, 2, 3].map(n => '<option' + (n === count ? ' selected' : '') + '>' + n + '</option>').join('')}</select></label>
      <label class="fx-check"><input type="checkbox" name="snap" ${doc.guides?.snap === false ? '' : 'checked'}>Snap strokes to the nearest direction</label>
      <p class="hint">Drag the numbered handles to move the guides. They stay in the project and disappear from image exports.</p>`,
      'Apply', doc.guides ? 'Remove guides' : null);
    if (!answer) return;
    if (answer.alternate) return doc.setGuides(null);
    const n = +answer.points;
    doc.setGuides({ points: Array.from({ length: n }, (_, i) => doc.guides?.points[i] ?? defaults[n === 1 ? 0 : i + 1]), snap: Boolean(answer.snap) });
  }
  function paint(ctx, pen, across) {
    const points = positions(doc), reach = Math.hypot(doc.width, doc.height);
    buttons.forEach((button, i) => {
      button.hidden = !points[i];
      if (!points[i]) return;
      const [x, y] = moving?.guides === doc.guides && moving?.i === i ? [moving.at[0] * doc.width, moving.at[1] * doc.height] : points[i];
      button.style.left = across(x) * zoom() + 'px';
      button.style.top = y * zoom() + 'px';
      ctx.save(); ctx.strokeStyle = palette[i]; ctx.lineWidth = pen.line; ctx.globalAlpha = .45; ctx.beginPath();
      for (let k = 0; k < 18; k++) {
        const dx = reach * Math.cos(k * Math.PI / 18), dy = reach * Math.sin(k * Math.PI / 18);
        ctx.moveTo(x - dx, y - dy); ctx.lineTo(x + dx, y + dy);
      }
      ctx.stroke(); ctx.restore();
    });
  }
  return { open, paint };
}
