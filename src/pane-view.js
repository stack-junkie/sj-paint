export function setupNavigator({doc, viewport, stage, state, documentView, setZoom, fit}) {
  const body = document.getElementById('navigator-body');
  body.innerHTML = `<div class="overview">
    <div tabindex="0" role="group" aria-label="Pan the canvas with the arrow keys">
      <canvas aria-label="Canvas overview"></canvas><span></span>
    </div></div><div class="pane-row">
    <button type="button" title="Fit picture">Fit</button>
    <input type="range" min="-3" max="3" step="0.05" aria-label="Navigator zoom">
    <button type="button" title="Reset zoom to 100%"></button></div>`;
  const box = body.firstElementChild, map = box.firstElementChild;
  const [canvas, frame] = map.children, [fitButton, slider, reset] = body.lastElementChild.children;
  fitButton.onclick = fit;
  slider.oninput = () => setZoom(2 ** Number(slider.value));
  reset.onclick = () => setZoom(1);
  function pan(event) {
    const r = map.getBoundingClientRect(), paper = stage.getBoundingClientRect(), view = viewport.getBoundingClientRect();
    const x = (event.clientX-r.left)/r.width, y = (event.clientY-r.top)/r.height;
    const [sx, sy] = documentView.turn.screen(x * doc.width * state.zoom, y * doc.height * state.zoom);
    viewport.scrollBy(sx-view.left - viewport.clientWidth/2, sy-view.top - viewport.clientHeight/2);
  }
  map.onpointerdown = e => {
    if (e.button !== 0) return;
    map.setPointerCapture(e.pointerId);
    pan(e);
  };
  map.onpointermove = e => { if (map.hasPointerCapture(e.pointerId)) pan(e); };
  map.onkeydown = e => {
    const step = {ArrowUp:[0,-48],ArrowDown:[0,48],ArrowLeft:[-48,0],ArrowRight:[48,0]}[e.key];
    if (!step) return;
    e.stopPropagation(); e.preventDefault();
    viewport.scrollBy(...step);
  };
  function outline() {
    if (!body.clientWidth) return;
    const r = stage.getBoundingClientRect(), view = viewport.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const percent = n => Math.max(0,Math.min(100,n*100))+'%';
    if (documentView.turn.angle) {
      const [x, y, w, h] = documentView.turn.visible(), width = doc.width * state.zoom, height = doc.height * state.zoom;
      Object.assign(frame.style, { left: percent(x / width), top: percent(y / height), right: percent(1 - (x + w) / width), bottom: percent(1 - (y + h) / height) });
      return;
    }
    frame.style.left = percent((view.left-r.left)/r.width);
    frame.style.top = percent((view.top-r.top)/r.height);
    frame.style.right = percent((r.right-view.left-viewport.clientWidth)/r.width);
    frame.style.bottom = percent((r.bottom-view.top-viewport.clientHeight)/r.height);
  }
  let revision, selection, dirty = true;
  function update() {
    if (body.parentElement.hidden || !box.clientWidth || !box.clientHeight) return;
    const scale = Math.min(box.clientWidth/doc.width, box.clientHeight/doc.height);
    const width = Math.max(1,Math.floor(doc.width*scale)), height = Math.max(1,Math.floor(doc.height*scale));
    if (dirty || revision !== doc.revision || selection !== doc.selection || width !== canvas.width || height !== canvas.height) {
      canvas.width = width; canvas.height = height;
      doc.renderTo(canvas.getContext('2d'),{part:{x:0,y:0,width,height,scale}});
      revision = doc.revision;
      selection = doc.selection;
      dirty = false;
    }
    canvas.style.transform = documentView.mirrored ? 'scaleX(-1)' : '';
    slider.value = Math.log2(state.zoom);
    reset.textContent = Math.round(state.zoom*100)+'%';
    outline();
  }
  doc.addEventListener('change',() => { dirty = true; });
  viewport.addEventListener('scroll',outline);
  const resize = new ResizeObserver(update);
  resize.observe(box);
  resize.observe(viewport);
  return {update};
}

export function setupTransform({doc, safe}) {
  const body = document.getElementById('transform-body');
  const fields = ['X','Y','Width','Height'];
  body.innerHTML = `<p>Make a selection to change its position or size.</p>
    <form><div class="transform-values">${fields.map((name,i) => `<label>${name} (px)
      <input type="number" required step="1" name="${name}" ${i>=2?'min="1"':''}></label>`).join('')}</div>
    <button class="accent" type="submit">Apply position and size</button></form>
    <div class="pane-row"><label>Degrees <input type="number" value="90" required step="any"></label>
    <button type="button">Rotate</button></div>
    <div class="pane-row"><button type="button">Flip horizontal</button><button type="button">Flip vertical</button></div>`;
  const [empty,form,rotate,flip] = body.children;
  const values = () => {
    const {bounds,frameWidth,frameHeight} = doc.getSelectionGeometry();
    return [bounds.x,bounds.y,Math.round(frameWidth),Math.round(frameHeight)];
  };
  let selection;
  function update() {
    if (body.parentElement.hidden || selection === doc.selection) return;
    selection = doc.selection;
    empty.hidden = Boolean(selection);
    form.hidden = rotate.hidden = flip.hidden = !selection;
    if (selection) values().forEach((v,i) => { form.elements[fields[i]].value = v; });
  }
  form.onsubmit = safe(e => {
    e.preventDefault();
    if (!selection || selection !== doc.selection) return;
    const [x,y,width,height] = fields.map(k => form.elements[k].valueAsNumber);
    const [,,w,h] = values();
    if (w===width && h===height) doc.moveSelection(x,y);
    else doc.resizeSelection(width,height,{x,y});
    update();
  });
  rotate.lastElementChild.onclick = safe(() => {
    const angle = rotate.querySelector('input');
    if (doc.selection && angle.reportValidity()) doc.rotate(angle.valueAsNumber);
    update();
  });
  for (const button of flip.children) button.onclick = safe(() => {
    if (doc.selection) doc.flip(button===flip.firstElementChild);
    update();
  });
  return {update};
}
