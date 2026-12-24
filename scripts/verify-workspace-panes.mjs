export async function verifyWorkspacePanes(page, check) {
  const context = await page.context().browser().newContext({viewport:{width:1480,height:960}});
  const errors = [];
  try {
    const target = await context.newPage();
    target.on('pageerror', error => errors.push(error.message));
    await target.goto(page.url());
    await target.locator('#overlay').waitFor();
    target.setDefaultTimeout(6000);
    await exercise(target,check);
    check('Pane workflows have no renderer errors',errors.length===0,errors);
  } finally { await context.close(); }
}

async function exercise(page,check) {
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const $ = s => page.locator(s);
  const toggle = async id => {
    await $('.pane-buttons [data-pane="'+id+'"]').click();
    await frame();
  };
  const height = async id => (await $('#'+id+'-panel').boundingBox()).height;
  const dock = async (id,key) => {
    await $('#'+id+'-panel .pane-toggle').press(key);
    await frame();
  };
  for (const width of [800,1280,1920]) {
    await page.setViewportSize({width,height:800});
    const fits = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.pane-buttons button')];
      return buttons.length===10 && buttons.every(b=>{
        b.scrollIntoView({inline:'nearest',block:'nearest'});
        const {left,top,width,height} = b.getBoundingClientRect();
        return width>=24 && height>=24 && b.contains(document.elementFromPoint(left+width/2,top+height/2));
      });
    });
    check('All pane shortcuts are reachable at '+width+'px',fits);
  }
  await page.setViewportSize({width:1480,height:960});
  await page.evaluate(() => {
    const d = paintApp.doc;
    d.newDocument(850,520);
    for (const [i,color] of ['#152d4e','#ef9555','#ffc887'].entries()) {
      d.begin(['Sky','Circle','Highlight'][i]);
      const c=d.activeLayer.canvas.getContext('2d');
      c.fillStyle=color;
      if (!i) c.fillRect(0,0,d.width,d.height);
      else { c.beginPath(); c.arc(425,260,170-i*45,0,2*Math.PI); c.fill(); }
      d.commit();
    }
    d.markSaved();
  });
  await toggle('history');
  await $('[data-step="undo"]').click(); await frame();
  check('History undo exposes the future step', await $('#history-list .undone').textContent()==='Highlight');
  await $('[data-step="redo"]').click(); await frame();
  check('History redo restores the saved revision',await page.evaluate(()=>!paintApp.doc.dirty && paintApp.doc.history.index===3));
  await $('#history-list [aria-selected=true]').press('ArrowUp'); await frame();
  check('Arrow keys move the active history step',await $('#history-list [aria-selected=true]').textContent()==='Circle');
  await $('#history-list .undone').click();
  await toggle('filters');
  await toggle('brushes');
  await $('#brushes-body input').fill('chalk');
  await $('#brushes-body [data-star="sjbrush:chalk"]').click();
  await $('#brushes-body [data-pick="sjbrush:chalk"]').click();
  check('Brush pane selects a drawing preset',await page.evaluate(()=>paintApp.state.tool==='sj-brush' && paintApp.state.sjBrush==='chalk'));
  await $('#filters-body input').fill('brightness');
  await $('#filters-body [data-star="brightness"]').click();
  await toggle('favorites');
  await $('#favorites-body select').selectOption('wand');
  check('Favorites combines brushes, filters and commands',await $('#favorites-body [data-pick]').count()===3);
  await $('#favorites-body [data-pick="brightness"]').click();
  await $('#dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await $('#dialog[open]').waitFor({state:'hidden'});
  await toggle('favorites');
  await $('#brushes-body input').fill('');
  await $('#brushes-body canvas[data-ready=true]').first().waitFor();
  await $('.layers-group button').click();
  const old=await height('filters');
  await $('#filters-panel .pane-fold').click(); await frame();
  check('Collapsed filter keeps its slot and returns space to its neighbors',await height('filters')<=42 && await height('history')>old &&
    await $('[data-dock="right"] > #filters-panel').count()===1);
  await $('#filters-panel .pane-fold').click(); await frame();
  check('Expanding returns the previous size',Math.abs(old-await height('filters'))<2);
  await $('#filters-panel .pane-fold').click();
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});
  // The preview worker redraws the strokes asynchronously after a theme change.
  await page.waitForFunction(()=>[...document.querySelectorAll('#brushes-body canvas')].slice(0,8).every(canvas=>{
    if (!canvas.width) return false;
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=0;i<data.length;i+=4) if(data[i]>160 && data[i+3]>32) return true;
    return false;
  }));
  await page.screenshot({path:'output/workspace-dark.png'});
  await dock('brushes','ArrowDown');
  await dock('filters','ArrowDown');
  check('Bottom dock keeps collapsed panes narrow',(await $('#filters-panel').boundingBox()).width<=42);
  await page.reload(); await $('#overlay').waitFor(); await frame();
  check('Dock and collapse survive reload',await $('[data-dock="bottom"] #filters-panel .pane-fold').getAttribute('aria-expanded')==='false');
  await $('#filters-panel .pane-fold').click();
  await page.evaluate(()=>{document.documentElement.dataset.theme='light';});
  await $('#brushes-body canvas[data-ready=true]').nth(2).waitFor();
  await page.screenshot({path:'output/workspace-light.png'});
  await toggle('favorites');
  check('Stars and command pins survive reload',await $('#favorites-body [data-pick]').count()===3);
  await $('#favorites-body [data-pick="wand"]').click();
  await toggle('tool-options');
  await $('#tool-options-body [data-control=tolerance]').press('ArrowRight');
  check('Tool options change the original control',await page.evaluate(()=>paintApp.state.tolerance===1 && document.querySelector('#tolerance').value==='1'));
  await $('#favorites-body [data-pick="sjbrush:chalk"]').click();
  await toggle('brush-settings');
  await $('#brush-settings-body [data-control=sj-stabilizer]').press('ArrowRight');
  check('The brush panel and tool options share the stabilizer',await $('#tool-options-body [data-control=sj-stabilizer]').inputValue()==='1');
  await $('#brush-settings-body [data-setting=grain]').press('ArrowLeft');
  await $('#brush-settings-body').getByText('Reset brush').click();
  check('Reset restores the original brush',await $('#brush-settings-body').getByText('Reset brush').isDisabled());
  for(const id of ['brushes','filters','tool-options','favorites','history']) await toggle(id);
  await toggle('transform');
  await page.evaluate(()=>paintApp.doc.selectRect(5,7,38,26)); await frame();
  await $('#transform-body input[name=X]').fill('14');
  await $('#transform-body input[name=Width]').fill('52');
  await $('#transform-body button[type=submit]').click(); await frame();
  check('Selection transforms use document coordinates',await page.evaluate(()=>{
    const g=paintApp.doc.getSelectionGeometry();return g.bounds.x===14 && g.frameWidth===52 && g.frameHeight===26;
  }));
  await $('#transform-body').getByText('Rotate',{exact:true}).click(); await frame();
  check('Rotation affects the selection',await page.evaluate(()=>paintApp.doc.getSelectionGeometry().bounds.height===52));
  await toggle('navigator');
  await page.evaluate(()=>paintApp.setZoom(3)); await frame();
  const map = $('#navigator-body canvas');
  const box = await map.boundingBox();
  await map.click({position:{x:box.width*.8,y:box.height*.8}}); await frame();
  check('Navigator pans the zoomed viewport',await page.evaluate(()=>document.querySelector('#viewport').scrollLeft>200));
  await page.screenshot({path:'output/workspace-controls.png'});
  await $('#navigator-panel .pane-toggle').click();
  const expanded=await height('navigator');
  await $('#navigator-panel .pane-fold').click(); await frame();
  check('Floating Navigator collapses',await height('navigator')<=42);
  await $('#navigator-panel .pane-fold').click(); await frame();
  check('Floating Navigator restores height',Math.abs(await height('navigator')-expanded)<2);
}
