import { createRecoveryStore } from '../electron/recovery-store.cjs';
import { writeFileAtomically } from '../electron/atomic-write.cjs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAINT_LIMITS } from '../src/engine.js';

// Helpers that run in the page. `copy(d)` takes a recovery copy and reports how many surfaces were encoded for it and
// whether it opens to the same pixels as a fresh `serialize()`.
const PAGE_HELPERS = () => {
  const real = window.createImageBitmap;
  let encoded = 0;
  window.createImageBitmap = (...args) => { encoded++; return real.apply(window, args); };
  const pixels = async url => {
    const bitmap = await real.call(window, await (await fetch(url)).blob()), canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const c = canvas.getContext('2d', { willReadFrequently: true }); c.drawImage(bitmap, 0, 0);
    return Array.from(c.getImageData(0, 0, canvas.width, canvas.height).data).join();
  };
  const shape = async project => JSON.stringify({ ...project, layers: await Promise.all(project.layers.map(async layer =>
    ({ ...layer, png: await pixels(layer.png), mask: layer.mask && await pixels(layer.mask) }))) });
  window.__copies = {
    async copy(d) {
      encoded = 0;
      const text = await d.recoveryText(), count = encoded;
      return { encoded: count, same: await shape(JSON.parse(text)) === await shape(d.serialize()) };
    },
    shape,
    restore() { window.createImageBitmap = real; },
  };
};

async function verifyRecoveryCopies(page, check) {
  await page.evaluate(PAGE_HELPERS);
  try {
    const steps = await page.evaluate(async () => {
      const { PaintDocument } = await import('/src/engine.js'), { copy } = window.__copies, out = {};
      const ink = (d, x, color = '#c01040') => { d.begin('Ink', { paint: true }); const c = d.paintCanvas.getContext('2d'); c.fillStyle = color; c.fillRect(x, 3, 6, 6); d.commit(); };
      const d = new PaintDocument(40, 30);
      d.addLayer('B'); d.addLayerMask(); d.addLayer('C'); ink(d, 2, '#1379b1');
      out.first = await copy(d);
      out.again = await copy(d);
      ink(d, 12); out.paint = await copy(d);
      d.undo(); out.undo = await copy(d);
      d.redo(); out.redo = await copy(d);
      d.fill(30, 20, '#00aa00'); out.fill = await copy(d);
      d.begin('Ink', { paint: true }); d.paintCanvas.getContext('2d').fillRect(20, 20, 8, 8); d.cancel(); out.cancel = await copy(d);
      d.begin('Ink', { paint: true }); d.paintCanvas.getContext('2d').fillRect(4, 20, 8, 8); out.open = await copy(d); d.commit();
      out.afterOpen = await copy(d);
      d.maskEditing = true; ink(d, 6, '#ffffff'); d.maskEditing = false; out.mask = await copy(d);
      d.selectRect(2, 2, 12, 12); d.translateSelection(3, 3); out.floating = await copy(d); out.floatingAgain = await copy(d);
      d.commitSelection(); out.dropped = await copy(d);
      d.flip(true); out.flip = await copy(d);
      d.deleteLayer(d.layers[0].id); out.deleted = await copy(d);
      out.cacheKept = d._encoded?.size;
      return out;
    });
    const s = steps;
    check('the first recovery copy encodes every layer and mask', s.first.encoded === 4 && s.first.same, s.first);
    check('a copy of an unchanged drawing encodes nothing', s.again.encoded === 0 && s.again.same, s.again);
    check('painting on a layer encodes only that layer again', s.paint.encoded === 1 && s.paint.same, s.paint);
    check('undo and redo encode the changed layer again and open to the same pixels', s.undo.encoded === 1 && s.undo.same && s.redo.encoded === 1 && s.redo.same, [s.undo, s.redo]);
    check('a fill is encoded again', s.fill.encoded === 1 && s.fill.same, s.fill);
    check('a canceled paint edit opens to the pixels from before it', s.cancel.same && s.cancel.encoded <= 1, s.cancel);
    check('a copy taken while an edit is open is never stored for later', s.open.same && s.afterOpen.same && s.afterOpen.encoded >= 1, [s.open, s.afterOpen]);
    check('painting a mask encodes the mask again', s.mask.encoded === 1 && s.mask.same, s.mask);
    check('a layer with a floating selection is encoded fresh each time', s.floating.same && s.floatingAgain.same && s.floatingAgain.encoded === 1 && s.dropped.same, [s.floating, s.floatingAgain, s.dropped]);
    check('a flip encodes every changed surface again', s.flip.same && s.flip.encoded >= 3, s.flip);
    check('a deleted layer leaves the cache', s.deleted.same && s.cacheKept <= 3, s.deleted);

    const random = async (broken = false) => page.evaluate(async broken => {
      const { PaintDocument } = await import('/src/engine.js'), { EDITS, seeded } = await import('/scripts/verify-large-edits.mjs');
      const { copy } = window.__copies, wrong = [], original = PaintDocument.prototype._touch;
      if (broken) PaintDocument.prototype._touch = function () {};
      try {
        for (let seed = 1; seed <= 12 && !wrong.length; seed++) {
          const random = seeded(seed), pick = n => Math.floor(random() * n), names = Object.keys(EDITS), d = new PaintDocument(24, 18);
          for (let step = 0; step < 50 && !wrong.length; step++) {
            const name = names[pick(names.length)];
            try { EDITS[name](d, pick); } catch (error) { wrong.push(`seed ${seed} step ${step} ${name}: ${error.message}`); break; }
            if (step % 3 === 0 && !(await copy(d)).same) wrong.push(`seed ${seed} step ${step} ${name}`);
          }
        }
      } finally { PaintDocument.prototype._touch = original; }
      return wrong;
    }, broken);
    const wrong = await random();
    check('random edits with a recovery copy every few steps open to the same pixels as a fresh save', wrong.length === 0, wrong);
    const caught = await random(true);
    check('the same random check fails when invalidation is switched off', caught.length > 0);
  } finally { await page.evaluate(() => window.__copies?.restore()); }
}

/**
 * A project that cannot be written whole must not replace anything. The worker gets PNGs that cannot end up in a project file:
 * one that is too large for a string, one whose text is no PNG and one of another size.
 */
async function verifyRefusedProjects(page, check) {
  const directory = await mkdtemp(join(tmpdir(), 'sj-refused-project-')), file = join(directory, 'drawing.sjpaint');
  const store = createRecoveryStore(directory, PAINT_LIMITS.maxEncodedProjectBytes);
  const context = await page.context().browser().newContext({ viewport: { width: 800, height: 560 } });
  const draft = async () => {
    const names = (await readdir(join(directory, 'recovery')).catch(() => [])).filter(name => name.endsWith('.draft'));
    return Promise.all(names.map(name => readFile(join(directory, 'recovery', name), 'utf8')));
  };
  try {
    const editor = await context.newPage();
    for (const [key, action] of Object.entries({
      listRecovery: store.list, writeRecovery: store.write, discardRecovery: store.discard,
      saveProject: async request => { await writeFileAtomically(file, request.text); return { name: 'drawing.sjpaint', target: 'drawing' }; },
    })) await editor.exposeFunction(key, action);
    await editor.addInitScript(() => {
      window.paintDesktop = { listRecovery, writeRecovery, discardRecovery, saveProject, setTitle() {}, confirmSaveChanges: async () => 'discard' };
      const Real = Worker;
      window.__png = { swap: null, answers: 0 };
      window.Worker = class extends Real {
        constructor(...args) { super(...args); if (String(args[0]).includes('recovery-worker')) this.addEventListener('message', () => { __png.answers++; }); }
        postMessage(data, transfer) { return __png.swap && data?.items ? super.postMessage({ ...data, items: data.items.map(() => ({ blob: __png.swap })) }) : super.postMessage(data, transfer); }
      };
    });
    await editor.goto(page.url());
    await editor.waitForFunction(() => window.paintApp);
    const ink = x => editor.evaluate(x => { const { doc } = paintApp; doc.begin('Ink', { paint: true }); doc.paintCanvas.getContext('2d').fillRect(x, 3, 6, 6); doc.commit(); }, x);
    const backUp = () => editor.evaluate(async () => {
      const before = __png.answers;
      window.dispatchEvent(new Event('blur'));
      for (let i = 0; i < 600 && __png.answers === before; i++) await new Promise(resolve => setTimeout(resolve, 50));
      await new Promise(resolve => setTimeout(resolve, 600));
    });
    await editor.evaluate(() => { paintApp.doc.newDocument(48, 48); Object.assign(paintApp.state, { name: 'drawing', project: true, format: 'sjpaint' }); });
    await ink(2); await editor.evaluate(() => paintApp.actions.save());
    const saved = await readFile(file, 'utf8');
    await ink(12); await backUp();
    const good = await draft();
    check('a drawing has a saved file and a newer recovery copy', JSON.parse(saved).layers.length === 1 && good.length === 1 && !good[0].includes(saved), good.length);
    for (const [name, kind, message] of [['a layer too large for a project file', 'huge', /500 MiB/], ['a layer that does not encode to a PNG', 'text', /not saved/], ['a layer PNG of another size', 'size', /not saved/]]) {
      await ink(22);
      await editor.evaluate(async kind => {
        if (kind === 'huge') { const part = new Uint8Array(50 * 1024 * 1024); __png.swap = new Blob(Array(8).fill(part), { type: 'image/png' }); }
        else if (kind === 'text') __png.swap = new Blob(['not a picture'], { type: 'text/plain' });
        else __png.swap = await (() => { const canvas = new OffscreenCanvas(9, 9); canvas.getContext('2d'); return canvas.convertToBlob(); })();
        document.querySelector('#toast').textContent = '';
        document.querySelector('#overlay').focus();
      }, kind);
      const count = await editor.evaluate(() => __png.answers);
      await editor.keyboard.press('Control+s');
      await editor.waitForFunction(count => __png.answers > count, count);
      await editor.waitForFunction(() => document.querySelector('#toast').textContent || !paintApp.doc.dirty);
      const after = await editor.evaluate(() => ({ toast: document.querySelector('#toast').textContent, dirty: paintApp.doc.dirty }));
      check(`a save with ${name} is refused and keeps the file and the unsaved mark`, message.test(after.toast) && after.dirty && await readFile(file, 'utf8') === saved, after);
      await backUp();
      const kept = await draft();
      check(`a recovery copy with ${name} is refused and keeps the last good one`, kept.length === 1 && kept[0] === good[0], kept.map(text => text.slice(0, 400)));
    }
    await editor.evaluate(async () => { __png.swap = null; await paintApp.actions.save(); });
    check('the next save that fits is written and clears the unsaved mark', await readFile(file, 'utf8') !== saved && await editor.evaluate(() => !paintApp.doc.dirty));
  } finally {
    await context.close();
    await rm(directory, { recursive: true, force: true });
  }
}

export async function verifyRecovery(page, check) {
  await verifyRecoveryCopies(page, check);
  await verifyRefusedProjects(page, check);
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
