export async function verifyTimeLapse(parent,check) {
  const context=await parent.context().browser().newContext();
  try {
    const page=await context.newPage();
    await page.goto(parent.url());
    await testRecording(page,check);
  } finally { await context.close(); }
}

async function testRecording(page,check) {
  const result=await page.evaluate(async()=>{
    const {PaintDocument}=await import('/src/engine.js');
    const {timeLapse,video,withRecording}=await import('/src/time-lapse.js');
    const doc=new PaintDocument(120,80), lapse=timeLapse(doc,message=>{throw new Error(message);});
    const ctx=doc.activeLayer.canvas.getContext('2d');
    ctx.fillStyle='#0000ff'; ctx.fillRect(0,0,120,80);
    await lapse.options(async()=>({exclude:doc.activeLayerId,record:'on'}),s=>s);
    doc.addLayer('Paint');
    function paint(color) {
      doc.begin('Draw',{paint:true});
      const c=doc.activeLayer.canvas.getContext('2d');
      c.fillStyle=color; c.fillRect(0,0,120,80); doc.commit();
    }
    paint('red'); paint('green'); doc.undo();
    const undo=lapse.count;
    doc.redo(); const redo=lapse.count;
    doc.undo(); paint('black');
    const snapshot=await lapse.snapshot();
    const draft=JSON.parse(await withRecording(await doc.recoveryText(),snapshot));
    const colors=[];
    for (const src of snapshot.images) {
      const image=new Image(); image.src=src; await image.decode();
      const sample=document.createElement('canvas').getContext('2d');
      sample.drawImage(image,0,0); colors.push([...sample.getImageData(10,10,1,1).data]);
    }
    const bytes=await video(snapshot.images,()=>{},new AbortController().signal);
    const file=new Blob([bytes],{type:'video/webm'}), url=URL.createObjectURL(file);
    const movie=document.createElement('video');
    await new Promise((resolve,reject)=>{movie.onloadeddata=resolve;movie.onerror=()=>reject(new Error('Video did not play'));movie.src=url;});
    URL.revokeObjectURL(url);
    await lapse.options(async()=>({exclude:doc.layers[0].id}),s=>s);
    doc.undo(); paint('orange');
    const paused=lapse.count;
    doc.newDocument(8,8);
    const cleared=lapse.count;
    await doc.load(draft); lapse.restore(draft.timeLapse);
    return {colors,undo,redo,paused,restored:lapse.count,cleared,width:movie.videoWidth,size:file.size};
  });
  const {colors,undo,redo,paused,restored,cleared,width,size}=result;
  check('Time-lapse excludes the reference and replaces undone frames on a new branch',undo===3 && redo===4 && colors.length===4 && colors[0].every(n=>n>245) && colors[2][0]>240 && colors[3][1]<10,result);
  check('Branching with recording paused drops undone steps too',paused===3,result);
  check('A recovery draft keeps frames until the document closes',restored===4 && cleared===0,result);
  check('Recorded WebM decodes at the drawing size',width===120 && size>100,result);
  const saved=await page.evaluate(async()=>{
    const {doc,actions}=paintApp;
    doc.newDocument(120,80);
    const pending=actions['time-lapse']();
    document.querySelector('#dialog button[type=submit]').click();
    await pending;
    doc.addLayer('Ink');
    let saved;
    window.paintDesktop={setTitle(){},exportFile:request=>{saved=request;return {name:request.suggestedName};}};
    try {
      await actions['export-replay']();
      return [saved?.format,saved?.suggestedName?.endsWith('.webm'),saved?.bytes?.slice(0,4).join(',')];
    } finally { delete window.paintDesktop;doc.newDocument(); }
  });
  check('File export passes a WebM to the desktop save dialog',saved.join()==='webm,true,26,69,223,163',saved);
}
