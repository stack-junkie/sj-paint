export async function verifyEditableLayers(parent,check) {
  const context=await parent.context().browser().newContext({viewport:{width:960,height:760}});
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(6500);
    await page.goto(parent.url());
    const reuse=await page.evaluate(async()=>{
      const {PaintDocument}=await import('/src/engine.js');
      const d=new PaintDocument(128,96);
      d.begin('Dot');
      d.activeLayer.canvas.getContext('2d').fillRect(20,30,6,4); d.commit(); d.markSaved();
      const first=d.composite().toDataURL();
      d.selectAll(); d.moveSelection(5,6);
      const rest=d.activeLayer.canvas;
      let reused=false;
      const moved=d.composite().toDataURL(), before=rest.toDataURL();
      try { d.attempt(()=>{d.commitSelection();reused=rest===d.activeLayer.canvas && moved===d.composite().toDataURL();throw new Error('cancel');}); } catch(e) { if(e.message!=='cancel') throw e; }
      const restored=!!d.selection && d.composite().toDataURL()===moved && d.activeLayer.canvas.toDataURL()===before;
      d.commitSelection();
      d.undo(); const undone=!d.dirty && first===d.composite().toDataURL();
      d.redo();
      const redone=d.dirty && moved===d.composite().toDataURL();
      d.selectRect(3,2,67,25); d.invertSelection();
      const mask=d.selection.mask;
      const inverted=mask.every((value,i)=>value===Number(i%128<3||i%128>=70||i<256||i>=27*128));
      return {restored,reused,undone,redone,inverted};
    });
    check('Select All reuses its empty layer and still rolls back, undoes and redoes',Object.values(reuse).every(Boolean),reuse);
    const open=id=>page.evaluate(id=>{void paintApp.actions[id]()},id);
    const apply=()=>page.locator('#dialog button[type=submit]').click();
    await page.evaluate(()=>{
      const {doc}=paintApp;
      doc.newDocument(480,320);
      const ctx=doc.activeLayer.canvas.getContext('2d');
      ctx.fillStyle='#ff0000'; ctx.fillRect(0,0,120,120);
    });
    await open('adjustment-layer');
    await page.locator('[name=hue]').evaluate(el=>{el.value=120; el.dispatchEvent(new Event('input',{bubbles:true}));});
    await apply();
    const colors=await page.evaluate(async()=>{
      const {doc}=paintApp;
      const color=(canvas=doc.composite())=>[...canvas.getContext('2d').getImageData(5,5,1,1).data].join(',');
      const green=color(), red=color(doc.layers[0].canvas);
      const project=JSON.parse(await doc.recoveryText());
      doc.setLayer(doc.activeLayerId,{opacity:.5}); const blend=color();
      doc.undo(); doc.deleteLayer(); const restored=color();
      await doc.load(project); const loaded=color();
      doc.setEditableLayer('adjustment',{...doc.activeLayer.adjustment,hue:-120}); const blue=color();
      doc.undo();
      return [red,green,blue,blend,restored,loaded,color(),doc.dirty];
    });
    check('Adjustment layer mixes, edits, removes, undoes and reopens without touching red pixels',JSON.stringify(colors)===JSON.stringify(['255,0,0,255','0,255,0,255','0,0,255,255','128,128,0,255','255,0,0,255','0,255,0,255','0,255,0,255',false]),colors);
    await open('vector-lines');
    const board=page.locator('.line-board'), mode=page.locator('#dialog [name=mode]');
    const drag=async(a,b,c,d)=>{
      const {x,y}=await board.boundingBox();
      await page.mouse.move(x+a,y+b); await page.mouse.down(); await page.mouse.move(x+c,y+d,{steps:3}); await page.mouse.up();
    };
    await page.keyboard.down('Shift');
    await drag(50,130,440,130); await drag(130,60,130,250); await drag(300,60,300,250);
    await page.keyboard.up('Shift');
    await mode.selectOption('cut'); await board.click({position:{x:210,y:130}});
    await apply();
    const exports=await page.evaluate(async()=>{
      const {savePsdFile,saveOraFile,savePaintFile}=await import('/src/files.js');
      const {writePsd}=await import('/src/sj-psd.js');
      const {writePaint}=await import('/src/paint-format.js');
      const {readOra}=await import('/src/sj-ora.js');
      const {doc}=paintApp,{width,height,resolution}=doc;
      const rgba=new Uint8Array(doc.composite().getContext('2d').getImageData(0,0,width,height).data.buffer);
      const layer={name:'Picture',rgba,visible:true,opacity:1};
      const sent=[],keep=request=>{sent.push(request.bytes);return {name:request.suggestedName};};
      window.paintDesktop={exportFile:keep,savePaint:keep};
      const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
      try {
        await savePsdFile(doc); await saveOraFile(doc); await savePaintFile(doc);
        const ora=await readOra(sent[1]);
        const psd=writePsd({width,height,resolution,composite:rgba,layers:[{...layer,blend:'normal',lockAlpha:false,clip:false}]});
        const paint=await writePaint({width,height,resolution,layers:[layer],background:[0,0,0,0]});
        return [same(sent[0],psd),ora.layers.length===1,same(sent[2],paint),doc.layers.length===3];
      } finally { delete window.paintDesktop; }
    });
    check('PSD, OpenRaster and Paint flatten the adjusted picture without changing the project',exports.every(Boolean),exports);
    const lines=await page.evaluate(async()=>{
      const {doc}=paintApp;
      const ink=x=>doc.composite().getContext('2d').getImageData(x,130,1,1).data[0];
      const out=[doc.activeLayer.paths.length,ink(85),ink(210),ink(340)];
      const project=doc.serialize(); doc.undo(); out.push(doc.layers.length); doc.redo();
      await doc.load(project); out.push(doc.activeLayer.paths[1].points[0][0]);
      doc.resize(960,640,{scale:true}); out.push(doc.activeLayer.paths[1].points[0][0]); doc.undo();
      project.layers.at(-1).paths=[{points:[]}];
      try { await doc.load(project); } catch { out.push(doc.activeLayer.paths.length); }
      return out;
    });
    check('Erase just the section between two crossings and retain editable paths through save and scale',JSON.stringify(lines)===JSON.stringify([4,0,255,0,2,300,600,4]),lines);
    await open('vector-lines');
    await mode.selectOption('move'); await drag(90,130,90,150); await drag(130,150,155,150);
    await mode.selectOption('node'); await drag(90,150,90,200);
    await apply();
    const points=await page.evaluate(()=>paintApp.doc.activeLayer.paths[0].points);
    check('Lines can move, resize and bend',points.length===3 && points[1][1]===200 && points[2][0]===155,points);
  } finally { await context.close(); }
}
