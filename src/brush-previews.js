import { drawBrushSample } from './sj-brushes.js';

// Brush edits replace the brush object. Weak keys let old custom tips and
// their previews go together. Keep just the most recent theme per brush.
const cache = new WeakMap();
let worker, pending, frame;
let jobs = [];

function paint(job, image) {
  cache.set(job.brush, { color: job.color, image });
  for (const canvas of job.targets) {
    if (!canvas.isConnected) continue;
    canvas.getContext('2d').drawImage(image, 0, 0);
    canvas.dataset.ready = 'true';
  }
}

function startWorker() {
  try {
    const thread = new Worker(new URL('./brush-preview-worker.js', import.meta.url), { type: 'module' });
    thread.onmessage = ({ data }) => {
      paint(pending, data);
      pending = null;
      next();
    };
    thread.onerror = event => {
      event.preventDefault();
      thread.terminate();
      worker = null;
      if (pending) jobs.unshift(pending);
      pending = null;
      schedule();
    };
    return thread;
  } catch {
    return null;
  }
}

function schedule() {
  if (!frame && !pending && jobs.length) frame = requestAnimationFrame(next);
}

function next() {
  frame = null;
  while (jobs.length) {
    const job = jobs.shift();
    if (!job.targets[0].isConnected || job.list.closest('[hidden]')) continue;
    const hit = cache.get(job.brush);
    if (hit?.color === job.color) {
      paint(job, hit.image);
      continue;
    }
    if (worker === undefined) worker = startWorker();
    if (worker) {
      pending = job;
      worker.postMessage({ brush: job.brush, color: job.color });
    } else {
      // If workers are unavailable, limit the fallback to one new sample per frame.
      const image = document.createElement('canvas');
      image.width = 120;
      image.height = 40;
      drawBrushSample(image.getContext('2d'), job.brush, { color: job.color, size: 12 });
      paint(job, image);
      schedule();
    }
    return;
  }
}

function prioritize(list) {
  if (jobs.length < 2) return;
  const { top, bottom } = list.getBoundingClientRect();
  const visible = [], rest = [];
  for (const job of jobs) {
    const box = job.targets[0].getBoundingClientRect();
    (box.bottom >= top && box.top <= bottom ? visible : rest).push(job);
  }
  jobs = visible.concat(rest);
}

export function previewBrushes(list, brushes, color) {
  const byCommand = new Map(brushes.map(brush => ['sjbrush:' + brush.id, brush]));
  const unique = new Map();
  for (const canvas of list.querySelectorAll('.brush-preview')) {
    const brush = byCommand.get(canvas.parentElement.dataset.command);
    if (!unique.has(brush)) unique.set(brush, { brush, color, list, targets: [] });
    unique.get(brush).targets.push(canvas);
  }
  // A new search replaces queued work. At most one old sample is in flight.
  jobs = [...unique.values()];
  list.onscroll = () => prioritize(list);
  if (list.scrollTop) prioritize(list);
  schedule();
}
