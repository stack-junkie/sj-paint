// Crunch recorder: turns a recorded sound into a loud, crushed version and draws its shape.
// The functions here are pure. Recording, playback and the dialog live in main.js.

export const CRUNCH_LIMITS = { maxSeconds: 30, stampWidth: 1600 };
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * Crush a mono recording. `amount` runs from 0 (unchanged) to 100.
 * More crunch means more bass, harder clipping, fewer loudness steps and a lower sample rate.
 */
export function crunch(samples, sampleRate, amount) {
  const a = clamp(Number(amount) || 0, 0, 100) / 100, out = new Float32Array(samples.length);
  if (!a) { out.set(samples); return out; }
  const drive = 1 + a * 40, bass = a * 4, k = 1 - Math.exp(-2 * Math.PI * 150 / sampleRate);
  const levels = 2 ** Math.round(16 - a * 13) / 2, hold = 1 + Math.floor(a * a * 24);
  let low = 0, held = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i % hold === 0) {
      const x = samples[i]; low += k * (x - low);
      held = Math.round(clamp((x + low * bass) * drive, -1, 1) * levels) / levels * .8;
    }
    out[i] = held;
  }
  return out;
}

/** The loudest value in each of `count` equal slices, from 0 to 1. */
export function waveformPeaks(samples, count) {
  const peaks = new Float32Array(count), step = samples.length / count;
  for (let i = 0; i < count; i++) {
    let peak = 0;
    for (let j = Math.floor(i * step), end = Math.max(j + 1, Math.floor((i + 1) * step)); j < end && j < samples.length; j++) peak = Math.max(peak, Math.abs(samples[j]));
    peaks[i] = Math.min(1, peak);
  }
  return peaks;
}

export const CRUNCH_SHAPES = [['bars', 'Bars'], ['mirror', 'Mirrored wave'], ['blocks', 'Blocks']];
/** Draw peaks across a width by height area of a context. */
export function drawPeaks(context, peaks, { shape = 'bars', color = '#000000', width, height }) {
  const count = peaks.length, step = width / count, middle = height / 2;
  context.save(); context.fillStyle = color;
  if (shape === 'mirror') {
    context.beginPath(); context.moveTo(0, middle);
    for (let i = 0; i < count; i++) context.lineTo((i + .5) * step, middle - Math.max(1, peaks[i] * middle));
    context.lineTo(width, middle);
    for (let i = count - 1; i >= 0; i--) context.lineTo((i + .5) * step, middle + Math.max(1, peaks[i] * middle));
    context.closePath(); context.fill();
  } else if (shape === 'blocks') {
    const cell = Math.max(2, Math.floor(step)), rows = Math.max(1, Math.floor(middle / cell));
    for (let i = 0; i < count; i++) for (let r = 0, lit = Math.max(1, Math.round(peaks[i] * rows)); r < lit; r++) {
      const x = Math.floor(i * step); context.fillRect(x, Math.floor(middle - (r + 1) * cell) + 1, cell - 1, cell - 1); context.fillRect(x, Math.floor(middle + r * cell), cell - 1, cell - 1);
    }
  } else {
    const bar = Math.max(1, step * .7);
    for (let i = 0; i < count; i++) { const reach = Math.max(1, peaks[i] * middle); context.fillRect(i * step + (step - bar) / 2, middle - reach, bar, reach * 2); }
  }
  context.restore();
}

/** Encode mono samples as a 16 bit PCM WAV file. */
export function encodeWav(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2), view = new DataView(bytes.buffer);
  const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
  return bytes;
}
