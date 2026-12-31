import { adjust, controls, drawPaths } from './editable-layers.js';
import { nearest, cutLine } from './line-edit.js';
import { bindPreview } from './preview-navigation.js';

function preview(doc, canvas, editing) {
  const scale = Math.min(1,1200/doc.width,900/doc.height);
  canvas.width = Math.max(1,Math.ceil(doc.width*scale));
  canvas.height = Math.max(1,Math.ceil(doc.height*scale));
  const count = doc.layers.indexOf(doc.activeLayer) + (editing ? 0 : 1);
  doc.renderTo(canvas.getContext('2d'),{ count, part:{x:0,y:0,width:canvas.width,height:canvas.height,scale} });
  return scale;
}

export async function adjustmentDialog(doc,dialog) {
  const settings=doc.activeLayer.adjustment;
  const pending=dialog('Adjustment layer',`
    <p class="fx-target">Adjust the picture below this layer. Open Adjustment layer again to change it. PSD, OpenRaster and Paint exports flatten the picture.</p>
    <div class="fx-preview"><figure><canvas></canvas><figcaption>Before</figcaption></figure><figure><canvas></canvas><figcaption>After</figcaption></figure></div>
    <div class="fx-controls">${controls.map(([key,label,max])=>`<label>${label} <output></output><input type="range" name="${key}" min="-${max}" max="${max}" value="${settings?.[key]??0}"></label>`).join('')}</div>`,
    settings?'Apply':'Add layer');
  const form=document.querySelector('#dialog form'), [before,after]=form.querySelectorAll('canvas');
  const scale=preview(doc,before,settings);
  const {width,height}=before;
  after.width=width; after.height=height;
  const values=()=>Object.fromEntries(controls.map(([key])=>[key,+form.elements[key].value]));
  const ctx=after.getContext('2d',{willReadFrequently:true});
  let mask;
  if (settings && doc.activeLayer.mask) {
    ctx.drawImage(doc.activeLayer.mask,0,0,doc.width*scale,doc.height*scale);
    mask=ctx.getImageData(0,0,width,height).data;
  }
  form.oninput=()=>{
    for (const [key] of controls) form.elements[key].previousElementSibling.value=form.elements[key].value;
    ctx.clearRect(0,0,width,height); ctx.drawImage(before,0,0);
    adjust(ctx,{x:0,y:0,width,height},values(),settings?doc.layerOpacity(doc.activeLayer):1,mask);
  };
  form.oninput();
  const dispose=bindPreview(form.querySelector('.fx-preview'));
  const answer=await pending;
  dispose();
  const settingsAfter=values();
  form.oninput=null;
  before.width=after.width=0;
  if (answer) doc.setEditableLayer('adjustment',settingsAfter);
}

export async function lineDialog(doc,state,dialog) {
  const original=doc.activeLayer.paths;
  const pending=dialog('Vector lines',`<div class="line-tools">
    <select aria-label="Line tool" name="mode"><option value="draw">Draw</option><option value="move">Move and resize</option><option value="node">Reshape</option><option value="cut">Erase to crossings</option></select>
    <input aria-label="Line color" name="ink" type="color" value="${state.primary}">
    <label>Width <input type="number" min="1" max="500" name="weight" value="${Math.min(500,Math.max(1,Math.round(state.size)))}"></label>
    <button type="button" name="remove">Delete line</button><button type="button" name="back">Undo</button>
    </div><p class="hint" aria-live="polite"></p><canvas class="line-board" aria-label="Vector line drawing area"></canvas>`,
    original?'Apply':'Add layer',original?'Rasterize':null);
  const form=document.querySelector('#dialog form'), canvas=form.querySelector('canvas'), ctx=canvas.getContext('2d');
  const {mode,ink,weight,remove,back}=form.elements, hint=form.querySelector('.hint');
  const base=document.createElement('canvas'), scale=preview(doc,base,original);
  canvas.width=base.width; canvas.height=base.height;
  const history=[];
  let paths=original??[], active=-1, drag;
  const unit=()=>canvas.width/canvas.getBoundingClientRect().width/scale;
  const pos=e=>{
    const r=canvas.getBoundingClientRect();
    return [(e.clientX-r.left)*canvas.width/r.width/scale,(e.clientY-r.top)*canvas.height/r.height/scale];
  };
  function corners(points) {
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
    for (const [a,b] of points) { x=Math.min(x,a); y=Math.min(y,b); u=Math.max(u,a); v=Math.max(v,b); }
    return [[x,y],[u,v]];
  }
  function paint() {
    ctx.resetTransform(); ctx.clearRect(0,0,canvas.width,canvas.height); ctx.drawImage(base,0,0);
    ctx.scale(scale,scale); drawPaths(ctx,paths);
    remove.disabled=!paths[active]; back.disabled=!history.length;
    if (!paths[active] || !['move','node'].includes(mode.value)) return;
    const points=paths[active].points, size=unit(), [[x,y],[u,v]]=corners(points);
    ctx.strokeStyle='#0078d4'; ctx.fillStyle='#fff'; ctx.lineWidth=size;
    if (mode.value==='move') ctx.strokeRect(x,y,u-x,v-y);
    for (const [a,b] of mode.value==='move'?[[u,v]]:points) {
      ctx.beginPath(); ctx.arc(a,b,4*size,0,Math.PI*2); ctx.fill(); ctx.stroke();
    }
  }
  function save(next,index=-1) {
    history.push(paths); if (history.length>60) history.shift();
    paths=next; active=index; paint();
  }
  mode.onchange=()=>{
    hint.textContent={draw:'Drag to draw. Hold Shift for a straight line.',move:'Drag a line to move it. Drag its lower right handle to resize.',node:'Select a line and drag a point. Drag between points to add a bend.',cut:'Click the part to erase. The cut stops where another line crosses.'}[mode.value];
    paint();
  };
  mode.onchange();
  back.onclick=()=>{ if (history.length) { paths=history.pop(); active=-1; paint(); } };
  remove.onclick=()=>save(paths.filter((_,i)=>i!==active));
  canvas.onpointerdown=e=>{
    if (drag || e.button!==0) return;
    const start=pos(e), radius=8*unit(), tool=mode.value, hit=nearest(paths,start,radius);
    if (tool==='cut') {
      if (hit) try { save(cutLine(paths,hit)); } catch (err) { hint.textContent=err.message; }
      return;
    }
    const near=([x,y])=>Math.hypot(start[0]-x,start[1]-y)<=radius;
    const before=paths;
    let node=-1, resize=false;
    if (tool==='draw') {
      if (!weight.reportValidity()) return;
      active=paths.length;
      paths=[...paths,{color:ink.value,width:+weight.value,points:[start,start]}];
    } else {
      resize=tool==='move' && paths[active] && near(corners(paths[active].points)[1]);
      if (!resize) active=hit?.index??-1;
      if (!paths[active]) { paint(); return; }
      if (tool==='node') {
        const points=paths[active].points;
        node=points.findIndex(near);
        if (node<0) node=Math.floor(hit.t)+1;
      }
    }
    drag={start,before,tool,node,resize,path:paths[active],id:e.pointerId};
    canvas.setPointerCapture(e.pointerId); paint();
  };
  canvas.onpointermove=e=>{
    if (drag?.id!==e.pointerId) return;
    const {start,tool,path,node,resize}=drag, at=pos(e), dx=at[0]-start[0], dy=at[1]-start[1];
    let points=path.points;
    if (tool==='draw') {
      points=e.shiftKey?[start,at]:[...paths[active].points.slice(0,drag.moved?undefined:1),at];
    } else if (tool==='node') {
      points=[...points];
      const p=points[node], insert=Math.hypot(p[0]-start[0],p[1]-start[1])>8*unit();
      points.splice(node,insert?0:1,at);
    } else if (resize) {
      const [[x,y],[u,v]]=corners(points);
      points=points.map(([a,b])=>[a+dx*(a-x)/(u-x||1),b+dy*(b-y)/(v-y||1)]);
    } else points=points.map(([a,b])=>[a+dx,b+dy]);
    drag.moved=true;
    paths=paths.map((p,i)=>i===active?{...path,points}:p); paint();
  };
  canvas.onpointerup=e=>{
    if (drag?.id!==e.pointerId) return;
    const next=paths; paths=drag.before; drag=null;
    if (paths!==next) save(next,active);
  };
  canvas.onlostpointercapture=()=>{ if (drag) { paths=drag.before; drag=null; active=-1; paint(); } };
  const answer=await pending;
  canvas.width=base.width=0;
  form.querySelector('.dialog-content').replaceChildren();
  if (answer?.alternate) doc.attempt(()=>{
    doc.setEditableLayer('paths',paths);
    doc.rasterizeLines();
  });
  else if (answer) doc.setEditableLayer('paths',paths);
}
