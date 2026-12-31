import PROJECT from './project-format.json' with { type:'json' };

const cap = 24 * 1024 * 1024;
const duration = 30;
const maxFrames = duration * 24;
const encode = canvas => new Promise((resolve,reject)=>{
  canvas.toBlob(blob=>{
    if (!blob) { reject(new Error('Frame could not be encoded.')); return; }
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result); reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  },'image/webp',.85);
});

export function timeLapse(doc,report) {
  let generation, recording=false, excluded='', frames=[], current, latest, used=0;
  function clear() {
    frames=[]; recording=false; excluded=''; current=latest=undefined; used=0;
  }
  function trim() {
    while (frames.length>maxFrames || used>cap) {
      // Thin the older part of the recording first. Keep its beginning and the latest drawing.
      frames=frames.filter((f,i)=>{
        if (i%2===0 || i>=frames.length*.65 || i===frames.length-1) return true;
        used-=f.size; return false;
      });
    }
  }
  function capture() {
    const target=doc.captureEditTarget();
    if (generation!==target.generation) { clear(); generation=target.generation; }
    if (target.transaction || (!recording && !frames.length)) return;
    const revision=doc.revision;
    // A newer revision after undo starts another branch, even while paused.
    if (latest!==undefined && revision>latest) {
      while (frames.at(-1)?.revision>current) used-=frames.pop().size;
    }
    const returning=latest!==undefined && revision<=latest && revision!==current;
    latest=Math.max(latest??revision,revision);
    current=revision;
    if (!recording || returning || frames.at(-1)?.revision===revision) return;
    try {
      const scale=Math.min(1,640/Math.max(doc.width,doc.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.ceil(doc.width*scale)); canvas.height=Math.max(1,Math.ceil(doc.height*scale));
      doc.renderTo(canvas.getContext('2d'),{excluded,part:{x:0,y:0,width:canvas.width,height:canvas.height,scale}});
      const frame={revision,size:0};
      frame.image=encode(canvas).then(data=>{
        if (frames.includes(frame)) {
          frame.size=data.length; used+=frame.size; trim();
        }
        return data;
      }).catch(()=>{ if (frames.includes(frame)) report('A time-lapse frame could not be recorded.'); return null; });
      frames.push(frame); trim();
    } catch { report('A time-lapse frame could not be recorded.'); }
  }
  generation=doc.captureEditTarget().generation;
  doc.addEventListener('change',capture);
  const active=()=>frames.filter(f=>f.revision<=doc.revision);
  async function snapshot() {
    if (!frames.length) return;
    const state={recording,excluded};
    state.images=(await Promise.all(active().map(f=>f.image))).filter(Boolean);
    return state;
  }
  function restore(data) {
    if (!Array.isArray(data?.images) || data.images.length>maxFrames) return;
    let bytes=0;
    if (data.images.some(s=>typeof s!=='string' || !s.startsWith('data:image/webp;base64,') || (bytes+=s.length)>cap)) return;
    clear();
    frames=data.images.map(image=>({image:Promise.resolve(image),size:image.length,revision:doc.revision}));
    used=bytes; current=latest=doc.revision; recording=data.recording===true;
    excluded=typeof data.excluded==='string'?data.excluded:'';
  }
  async function options(dialog,esc) {
    const count=active().length;
    const answer=await dialog('Time-lapse',`
      <p class="hint">${count} frames. Recording keeps small copies of this drawing with its recovery copy. Export a video before closing the drawing. Changing the excluded layer starts a new recording.</p>
      <label>Leave out<select name="exclude"><option value="">Include all visible layers</option>
      ${doc.layers.map(l=>`<option value="${esc(l.id)}" ${l.id===excluded?'selected':''}>${esc(l.name)}</option>`).join('')}</select></label>
      <label class="fx-check"><input type="checkbox" name="record" ${recording||!count?'checked':''}>Record changes</label>
      <p class="hint">Use File &gt; Export time-lapse to save up to 30 seconds of WebM video. Undo removes the corresponding steps.</p>`,'Apply',count?'Clear recording':null);
    if (!answer) return;
    if (answer.alternate || answer.exclude!==excluded) clear();
    if (answer.alternate) return true;
    excluded=answer.exclude; recording=!!answer.record; capture(); return true;
  }
  return {options,snapshot,restore,get count(){return active().length;}};
}

export async function withRecording(project, recording) {
  const data=await recording;
  if (!data?.images.length) return project;
  const extra=',"timeLapse":'+JSON.stringify(data)+'}';
  if (new Blob([project,extra]).size>PROJECT.limits.maxProjectBytes) return project;
  return project.slice(0,-1)+extra;
}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function video(images,progress,signal) {
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
  const decode=async src=>{const image=new Image(); image.src=src; await image.decode(); return image;};
  const last=await decode(images.at(-1));
  canvas.width=Math.max(2,Math.ceil(last.width/2)*2); canvas.height=Math.max(2,Math.ceil(last.height/2)*2);
  const stream=canvas.captureStream(24), parts=[];
  try {
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:3000000});
    let error;
    const done=new Promise(resolve=>{
      recorder.ondataavailable=e=>parts.push(e.data);
      recorder.onerror=e=>{error=e.error;resolve();};
      recorder.onstop=resolve;
    });
    recorder.start();
    const step=Math.min(300,duration*1000/images.length), start=performance.now();
    for (let i=0;i<images.length;i++) {
      if (signal.aborted || error) break;
      const image=i===images.length-1?last:await decode(images[i]);
      ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
      const scale=Math.min(canvas.width/image.width,canvas.height/image.height);
      const w=image.width*scale, h=image.height*scale;
      ctx.drawImage(image,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
      progress((i+1)/images.length);
      await wait(Math.max(0,start+(i+1)*step-performance.now()));
    }
    if (recorder.state!=='inactive') recorder.stop();
    await done;
    if (error) throw error;
    if (!signal.aborted) return new Uint8Array(await new Blob(parts).arrayBuffer());
  } finally { stream.getTracks().forEach(t=>t.stop()); }
}
