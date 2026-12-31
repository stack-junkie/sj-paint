export async function verifyDrawingAids(parent, check) {
  const context = await parent.context().browser().newContext({ viewport: { width: 940, height: 690 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(parent.url());
    const invoke = id => page.evaluate(id => { void paintApp.actions[id](); }, id);
    const apply = () => page.locator('#dialog button[type=submit]').click();
    const stage = page.locator('#stage');
    const reset = () => page.evaluate(() => { paintApp.doc.newDocument(300,180); paintApp.setZoom(1); });
    await reset();
    const drag = async (x,y,u,v) => {
      await page.mouse.move(x,y); await page.mouse.down();
      await page.mouse.move(u,v,{steps:6}); await page.mouse.up();
    };
    for (const n of [1,2,3]) {
      await invoke('perspective-guides');
      await page.selectOption('#dialog [name=points]', String(n));
      await apply();
      await page.waitForFunction(n => document.querySelectorAll('.vanishing-point:not([hidden])').length === n, n);
    }
    const {x,y} = await stage.boundingBox();
    await drag(x+150,y+76,x+150,y+90);
    const saved = await page.evaluate(async () => {
      const doc = paintApp.doc, data = doc.serialize();
      doc.undo(); const old = doc.guides.points[0][1]; doc.redo();
      const pixels = doc.composite().getContext('2d').getImageData(0,0,300,180).data;
      await doc.load(data);
      let rejected = false;
      try { await doc.load({...data,guides:{snap:true,points:[[2,0]]}}); } catch { rejected = true; }
      return { old, point:doc.guides.points[0], clean:!doc.dirty, rejected, plain:pixels.every((n,i)=>n===pixels[i%4]) };
    });
    check('Guide movement undoes, reloads, validates and stays out of the picture',saved.old===.42 && saved.point.every(v=>Math.abs(v-.5)<.01) && saved.clean && saved.plain && saved.rejected,saved);
    await page.evaluate(() => { const {doc,state}=paintApp; state.tool='pencil'; doc.setGuides({snap:true,points:[[.5,.5]]}); });
    await drag(x+35,y+90,x+105,y+106);
    const ink = (x,y) => page.evaluate(([x,y])=>paintApp.doc.activeLayer.canvas.getContext('2d').getImageData(x-3,y-3,7,7).data.some((n,i)=>i%4===3 && n>0),[x,y]);
    check('The pencil follows the selected perspective axis',await ink(90,90) && !await ink(90,103));
    await reset();
    await invoke('rotate-view');
    await page.fill('#dialog [name=angle]','90'); await apply();
    await page.waitForSelector('.turned-picture');
    const box = await stage.boundingBox();
    check('Turning the view keeps saved state and history',Math.abs(box.width-180)<1 && await page.evaluate(()=>!paintApp.doc.canUndo && !paintApp.doc.dirty),box);
    await drag(box.x+120,box.y+40,box.x+120,box.y+90);
    check('A stroke on the turned view lands in picture coordinates',await ink(60,60) && !await ink(120,60));
    const zoomed = await page.evaluate(async()=>{
      const stage=document.querySelector('#stage'), plot=()=>{
        const r=stage.getBoundingClientRect();
        return [r.left+r.width*.72,r.top+r.height*.32];
      };
      const before=plot();
      for(let i=0;i<6;i++) stage.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:before[0],clientY:before[1],ctrlKey:true,deltaY:-100}));
      await new Promise(requestAnimationFrame);
      const after=plot();
      return {error:Math.hypot(before[0]-after[0],before[1]-after[1]),zoom:paintApp.state.zoom};
    });
    check('Ctrl-wheel keeps a point in place on the turned view',zoomed.error<2 && zoomed.zoom>1.7,zoomed);
    await invoke('reset-view-angle');
    await page.evaluate(()=>paintApp.setZoom(1));
    await page.waitForFunction(()=>document.querySelector('#stage').offsetWidth===300);
    await page.keyboard.down('Alt'); await page.keyboard.down('Shift');
    await drag(x+120,y+90,x+180,y+90);
    await page.keyboard.up('Shift'); await page.keyboard.up('Alt');
    check('Shortcut drag turns the view and reset restores it',await stage.evaluate(s=>s.style.transform.includes('30deg')));
    await invoke('reset-view-angle');
    check('Reset keeps the stroke',await stage.evaluate(s=>!s.style.transform) && await ink(60,60));
  } finally { await context.close(); }
}
