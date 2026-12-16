import { createRecoveryStore } from '../electron/recovery-store.cjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAINT_LIMITS } from '../src/engine.js';

export async function verifyRecovery(page, check) {
  const directory = await mkdtemp(join(tmpdir(), 'sj-drawing-recovery-'));
  const store = createRecoveryStore(directory, PAINT_LIMITS.maxEncodedProjectBytes);
  const context = await page.context().browser().newContext({viewport:{width:800,height:560}});
  const saved = [], errors = [];
  let editor, writes = 0;
  async function launch() {
    await store.startSession();
    editor = await context.newPage();
    editor.on('pageerror', err => errors.push(err.message));
    for (const [key, action] of Object.entries({
      listRecovery: store.list, readRecovery: store.read, discardRecovery: store.discard,
      writeRecovery: async request => { const result = await store.write(request); writes++; return result; },
      saveProject: request => { saved.push(request); return { name: request.suggestedName, target:'new-project' }; },
    })) await editor.exposeFunction(key, action);
    await editor.addInitScript(() => {
      window.paintDesktop = {
        listRecovery, readRecovery, discardRecovery, writeRecovery, saveProject, setTitle() {},
        confirmSaveChanges: async () => 'discard', onCloseRequested: fn => { window.askClose = fn; },
        finishClose: async response => { window.closedAnswer = response; }
      };
    });
    await editor.goto(page.url());
    await editor.waitForFunction(() => window.paintApp);
    editor.setDefaultTimeout(6000);
  }
  async function flush() {
    const count = writes;
    await editor.evaluate(() => window.dispatchEvent(new Event('blur')));
    for (let i=0; i<100 && writes===count; i++) await new Promise(resolve => setTimeout(resolve,30));
    check('an unsaved change reaches the private recovery store', writes > count);
  }
  const confirm = () => editor.locator('#dialog button[type=submit]').click();
  const settings = () => editor.locator('.menubar [data-action=settings]').click();
  try {
    await launch();
    await editor.evaluate(() => {
      const d = paintApp.doc;
      d.newDocument(48,48);
      d.addLayer('Ink & paper');
      d.begin('Paint');
      const c = d.activeLayer.canvas.getContext('2d');
      c.fillStyle = '#1379b1';
      c.fillRect(1,2,25,19);
      d.commit();
      d.setLayer(d.activeLayerId,{opacity:.75,lockAlpha:true});
      d.selectRect(0,0,20,20);
    });
    await flush();
    check('taking a backup leaves the selection and unsaved state intact', await editor.evaluate(() => !!paintApp.doc.selection && paintApp.doc.dirty));
    await editor.close();
    await launch();
    await editor.locator('#dialog select[name=draft]').waitFor();
    check('launch after an interruption offers a recovery copy', (await store.list()).length===1);
    await editor.locator('#dialog-cancel').click();
    check('Later keeps the draft and the new document untouched', (await store.list()).length===1 && await editor.evaluate(() => !paintApp.doc.dirty));
    await settings();
    await editor.locator('#review-recovery').click();
    await confirm();
    await editor.waitForFunction(() => paintApp.doc.dirty);
    const result = await editor.evaluate(() => {
      const {doc:d,state} = paintApp;
      return [d.layers.length,d.activeLayer.name,d.activeLayer.opacity,d.activeLayer.lockAlpha,
        ...d.activeLayer.canvas.getContext('2d').getImageData(6,7,1,1).data, state.format,d.dirty];
    });
    check('recovery restores layered pixels and metadata as an unsaved project',
      result.join() === '2,Ink & paper,0.75,true,19,121,177,255,sjpaint,true', result);
    await editor.evaluate(() => paintApp.actions.save());
    check('saving recovery requests a new path and retires its draft', saved.length===1 && !saved[0].target &&
      saved[0].suggestedName.endsWith('.sjpaint') && !(await store.list()).length &&
      await editor.evaluate(() => !paintApp.doc.dirty));
    await editor.evaluate(() => paintApp.doc.addLayer());
    await flush();
    await editor.evaluate(() => window.askClose('test'));
    check('explicit discard approves close', await editor.evaluate(() => window.closedAnswer.allow));
    await editor.close();
    await launch();
    check('accepted discard removes the current recovery file', !(await store.list()).length);
    await settings();
    await editor.locator('[name=recovery]').uncheck();
    await confirm();
    const disabled = writes;
    await editor.evaluate(() => { paintApp.doc.addLayer(); window.dispatchEvent(new Event('blur')); });
    await editor.close();
    await launch();
    await settings();
    check('the recovery preference survives a restart', !await editor.locator('[name=recovery]').isChecked() &&
      writes===disabled && !(await store.list()).length);
    await editor.locator('[name=recovery]').check();
    await confirm();
    await editor.close();
    await store.write({name:'Bad image',project:JSON.stringify({format:'sj-paint',version:1,layers:[]})});
    await store.startSession();
    await store.write({name:'Second copy',project:saved[0].text});
    await launch();
    const chooser = editor.locator('#dialog select[name=draft]');
    await chooser.waitFor();
    const index = await chooser.evaluate(el => [...el.options].find(option => option.textContent.startsWith('Bad image')).value);
    await chooser.selectOption(index);
    await confirm();
    await editor.waitForFunction(() => document.querySelector('#toast').textContent.includes('Could not open'));
    check('a malformed draft stays available and cannot replace the document', (await store.list()).length===2 &&
      await editor.evaluate(() => !paintApp.doc.dirty && paintApp.doc.layers.length===1));
    await settings();
    await editor.locator('#review-recovery').click();
    await chooser.selectOption(index);
    await editor.locator('#dialog-alternate').click();
    await confirm();
    await chooser.waitFor();
    const remaining = await store.list();
    check('Delete copy removes only the confirmed choice', remaining.length===1 && remaining[0].name==='Second copy',remaining);
    // A saved drawing that stops abruptly comes back without its file path.
    await editor.locator('#dialog-cancel').click();
    for (const draft of await store.list()) await store.discard(draft.id);
    await editor.evaluate(() => { paintApp.doc.newDocument(16,16); paintApp.doc.addLayer('Kept'); Object.assign(paintApp.state,{project:true,format:'sjpaint'}); });
    await editor.evaluate(() => paintApp.actions.save());
    const filed = saved.length;
    check('a saved drawing has a file path before the interruption', saved.at(-1).target===undefined && await editor.evaluate(() => !paintApp.doc.dirty));
    await editor.evaluate(() => paintApp.doc.addLayer('After save'));
    await flush();
    await editor.close();
    await launch();
    const stopped = await store.list();
    check('an abrupt stop leaves one recovery copy', stopped.length===1 && stopped[0].name!=='', stopped);
    await editor.locator('#dialog select[name=draft]').waitFor();
    await confirm();
    await editor.waitForFunction(() => paintApp.doc.dirty && paintApp.doc.layers.some(layer => layer.name==='After save'));
    await editor.evaluate(() => paintApp.actions.save());
    check('a recovered drawing asks for a destination and never reuses the original path', saved.length===filed+1 && saved.at(-1).target===undefined &&
      saved.at(-1).suggestedName.endsWith('.sjpaint') && !(await store.list()).length);
    // A normal close, with or without unsaved work, leaves no copy behind.
    await editor.evaluate(() => window.askClose('saved'));
    check('closing a saved drawing is allowed', await editor.evaluate(() => window.closedAnswer.allow));
    await editor.close();
    await launch();
    check('closing a saved drawing leaves no recovery copy', !(await store.list()).length && !await editor.locator('#dialog select[name=draft]').count());
    await editor.evaluate(() => paintApp.doc.addLayer('Unsaved'));
    await flush();
    await editor.evaluate(() => window.askClose('unsaved'));
    check('closing and discarding unsaved work is allowed', await editor.evaluate(() => window.closedAnswer.allow));
    await editor.close();
    await launch();
    check('closing and discarding unsaved work leaves no recovery copy', !(await store.list()).length);
    check('the recovery workflow reports no page errors',errors.length===0,errors);
  } finally {
    await context.close();
    await rm(directory,{recursive:true,force:true});
  }
}
