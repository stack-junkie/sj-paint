import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startRecovery } from '../src/recovery.js';

function fixture() {
  const callbacks = new Map(), calls = [], messages = [];
  const doc = Object.assign(new EventTarget(), {
    dirty: false, revision: 1, generation: 1,
    captureEditTarget() { return { generation: this.generation }; },
    async recoveryText() { return JSON.stringify({ revision: this.revision }); },
    change(dirty = true) { this.revision++; this.dirty = dirty; this.dispatchEvent(new Event('change')); }
  });
  const desktop = {
    listRecovery: async () => [],
    writeRecovery: async request => calls.push(['write', JSON.parse(request.project).revision]),
    discardRecovery: async id => calls.push(['delete', id]),
  };
  let seq = 0, busy = false;
  const clock = {
    setTimeout(fn, delay) { callbacks.set(++seq, { fn, delay }); return seq; },
    clearTimeout(id) { callbacks.delete(id); }
  };
  const recovery = startRecovery({ doc, desktop, clock, storage: { getItem(){}, setItem(){}, removeItem(){} },
    busy: () => busy, name: () => 'Ink', report: message => messages.push(message) });
  return { doc, desktop, recovery, calls, messages, callbacks, setBusy(value) { busy = value; } };
}

test('continuous drawing cannot postpone the first backup forever', async () => {
  const {doc,calls,callbacks,recovery,setBusy} = fixture();
  doc.change();
  const first = [...callbacks.values()][0];
  for (let i=0; i<30; i++) doc.change();
  assert.deepEqual([...callbacks.values()], [first]);
  assert.equal(first.delay, 5000);
  setBusy(true);
  await recovery.flush();
  assert.equal(calls.length, 0);
  assert.equal([...callbacks.values()][0].delay,1000);
  setBusy(false);
  await recovery.flush();
  await recovery.flush();
  assert.deepEqual(calls, [['write',32]]);
  doc.change(false);
  await recovery.settled();
  assert.deepEqual(calls.at(-1),['delete',undefined]);
});

test('save or document replacement while encoding cancels the stale write', async () => {
  const {doc,calls,recovery} = fixture();
  let finish;
  doc.recoveryText = () => new Promise(resolve => { finish = resolve; });
  doc.change();
  const encoding = recovery.flush();
  doc.generation++; doc.change(false);
  finish('{"revision":2}');
  await encoding;
  assert.deepEqual(calls, []);
});

test('a slow write followed by discard and a newer document clears only the old draft', async () => {
  const {doc,desktop,calls,recovery} = fixture();
  const started = Promise.withResolvers(), wait = Promise.withResolvers();
  const write = desktop.writeRecovery;
  desktop.writeRecovery = async input => { started.resolve(); await wait.promise; return write(input); };
  doc.change();
  const pending = recovery.flush();
  await started.promise;
  doc.generation++; doc.change(false); doc.change();
  wait.resolve();
  await pending;
  await recovery.flush();
  assert.deepEqual(calls, [['write',2],['delete',undefined],['write',4]]);
});

test('a recovered draft survives a failed handoff and an opt-out', async () => {
  const {doc,desktop,calls,recovery,messages} = fixture();
  const write = desktop.writeRecovery;
  desktop.writeRecovery = async () => { throw new Error('disk full'); };
  doc.change(); recovery.adopt('previous');
  await recovery.flush();
  assert.equal(messages.length,1);
  recovery.setEnabled(false);
  await recovery.settled();
  assert.deepEqual(calls,[['delete',undefined]]);
  desktop.writeRecovery = write;
  recovery.setEnabled(true);
  await recovery.flush();
  await recovery.settled();
  assert.deepEqual(calls.slice(-2), [['write',2],['delete','previous']]);
  assert.equal(recovery.warning, undefined);
});
