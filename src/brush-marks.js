import { cutout } from './brush-cutouts.js';
import { drawGoat, drawPepper } from './brush-figures.js';

// Marks use tip-local coordinates. The previous center joins adjacent stamps on curves.
export function drawMark(c, tip, ink, index, variation, previous, accent, detail = false) {
  const [px, py] = previous || [-0.12, 0],
    side = index % 2 ? 1 : -1,
    v = variation,
    pi = Math.PI;
  const alpha = c.globalAlpha;
  c.lineJoin = c.lineCap = 'round';
  function line(points, width = 0.07, tone = ink, opacity = 1) {
    c.strokeStyle = tone;
    c.lineWidth = width;
    c.globalAlpha = alpha * opacity;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  }
  function oval(x, y, a, b, angle = 0, tone = ink, opacity = 1) {
    c.globalAlpha = alpha * opacity;
    c.fillStyle = tone;
    c.beginPath();
    c.ellipse(x, y, a, b, angle, 0, 2 * pi);
    c.fill();
  }
  function track(y, width, tone = ink, opacity = 1) {
    line(
      [
        [px, py + y],
        [0, y],
      ],
      width,
      tone,
      opacity
    );
  }
  function leaf(x, y, length, angle, width) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.fillStyle = ink;
    c.globalAlpha = alpha;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(length * 0.2, -width, length * 0.75, -width, length, 0);
    c.bezierCurveTo(length * 0.65, width, length * 0.22, width, 0, 0);
    c.fill();
    line(
      [
        [0, 0],
        [length * 0.78, 0],
      ],
      0.035,
      accent,
      0.8
    );
    c.restore();
  }
  switch (tip) {
    case 'vine':
    case 'fern':
    case 'ivy': {
      track(0, 0.085);
      const fern = tip === 'fern',
        ivy = tip === 'ivy',
        d = ivy ? 1 : side;
      line(
        [
          [0, 0],
          [0.12, d * 0.21],
        ],
        0.055
      );
      leaf(0.1, 0.16 * d, 0.55 + 0.28 * v, d * (fern ? 0.8 : 1.12) + v * 0.18, fern ? 0.105 : 0.29);
      if (ivy) leaf(0.12, 0.16, 0.55, 2.12, 0.26);
      if (fern) leaf(0, 0, 0.88, -d * 0.8, 0.11);
      break;
    }
    case 'moss':
      for (let n = 0; n < 17; n++) {
        const a = n * 2.4 + v,
          r = 0.72 * Math.sqrt(n / 17);
        oval(Math.cos(a) * r, Math.sin(a) * r, 0.16 + 0.09 * v, 0.17, a, ink, 0.55 + (0.4 * (n % 3)) / 2);
      }
      break;
    case 'wildflower': {
      const petals = 4 + Math.floor(v * 5);
      for (let n = 0; n < petals; n++) {
        const a = (n * 2 * pi) / petals;
        oval(0.48 * Math.cos(a), 0.48 * Math.sin(a), 0.41, 0.17, a);
      }
      oval(0, 0, 0.23, 0.23, 0, accent);
      break;
    }
    case 'pine':
    case 'trees':
      line(
        [
          [0, -0.95],
          [0, 0.94],
        ],
        0.095
      );
      if (tip === 'trees' && v > 0.55) {
        oval(0, -0.2, 0.6, 0.69);
        oval(-0.28, 0.02, 0.4, 0.43);
        break;
      }
      for (let i = 0; i < 9; i++) {
        const y = -0.91 + i * 0.15,
          w = (0.1 + i * 0.063) * (0.78 + 0.25 * v);
        line(
          [
            [-w, y + 0.33],
            [0, y],
            [w, y + 0.33],
          ],
          tip === 'pine' ? 0.19 : 0.115
        );
      }
      break;
    case 'rail':
      line(
        [
          [0, -0.8],
          [0, 0.8],
        ],
        0.16
      );
      for (const d of [-1, 1]) {
        track(d * 0.49, 0.18);
        track(d * 0.49 - 0.04, 0.042, accent);
      }
      break;
    case 'ridge':
      line(
        [
          [-0.93, 0.65],
          [0, -0.65 - v * 0.23],
          [0.91, 0.65],
        ],
        0.1
      );
      for (let k = 0; k < 5; k++)
        line(
          [
            [k * 0.12, -0.51 + k * 0.2],
            [k * 0.14 - 0.27, 0.03 + k * 0.15],
          ],
          0.06
        );
      break;
    case 'road':
      if (!detail) track(0, 1.12);
      else
        line(
          [
            [-0.45, 0],
            [0, 0],
          ],
          0.085,
          accent
        );
      break;
    case 'coast':
      track(0, 0.074);
      for (let k = 0; k < 5; k++) {
        c.beginPath();
        c.lineWidth = 0.04;
        c.strokeStyle = ink;
        c.arc(k * 0.11 - 0.3, v * 0.34 + k * 0.1, 0.05 + 0.09 * v, 0, 2 * pi);
        c.stroke();
      }
      break;
    case 'cord':
    case 'braid':
      if (!detail) {
        track(0, 0.76);
        break;
      }
      for (const d of tip === 'cord' ? [1] : [-1, 1]) {
        const a = tip === 'cord' ? 0.9 : d * 0.64;
        oval(0, tip === 'cord' ? 0 : d * 0.22, 0.56, 0.23, a, accent);
        oval(0.015, tip === 'cord' ? 0 : d * 0.22, 0.49, 0.155, a);
        oval(-0.035, tip === 'cord' ? -0.07 : d * 0.22 - 0.055, 0.35, 0.042, a, accent, 0.65);
      }
      break;
    case 'zip':
      for (const d of [-1, 1]) track(d * 0.37, 0.19);
      line(
        [
          [0, side * 0.37],
          [0, side * 0.09],
          [0.09, side * 0.09],
        ],
        0.145
      );
      break;
    case 'stitch':
      track(-0.4, 0.06);
      line(
        [
          [0, -0.4],
          [0, 0.44],
          [0.14, 0.5],
        ],
        0.078
      );
      break;
    case 'lights':
      track(0, 0.06);
      line(
        [
          [0, 0],
          [0, 0.32],
        ],
        0.11
      );
      c.shadowColor = ink;
      c.shadowBlur = 7;
      oval(0, 0.59, 0.21, 0.32);
      oval(-0.06, 0.54, 0.06, 0.14, 0, accent);
      break;
    case 'film':
      for (const d of [-1, 1]) {
        track(d * 0.78, 0.09);
        track(d * 0.42, 0.09);
        line(
          [
            [0, 0.42 * d],
            [0, 0.78 * d],
          ],
          0.22
        );
      }
      if (index % 3 === 0)
        line(
          [
            [0, -0.42],
            [0, 0.42],
          ],
          0.08
        );
      break;
    case 'tube':
      if (detail) track(0, 0.22, accent);
      else track(0, 0.72);
      break;
    case 'fairy':
      oval(0, 0, 0.32, 0.32, 0, ink, 0.38);
      oval(0, 0, 0.19, 0.19);
      if (v > 0.6) {
        oval(0, 0, 0.07, 0.84);
        oval(0, 0, 0.66, 0.06);
      }
      oval(0, 0, 0.08, 0.08, 0, accent);
      break;
    case 'bokeh':
      oval(0, 0, 1, 1, 0, ink, 0.68);
      c.strokeStyle = ink;
      c.lineWidth = 0.067;
      c.globalAlpha = alpha;
      c.stroke();
      break;
    case 'aurora':
      oval(0, 0, 0.22, 0.93, -0.29, ink, 0.4);
      oval(0, 0.5, 0.19, 0.3, -0.29);
      break;
    case 'fork': {
      const bend = [px * 0.5, (v - 0.5) * 0.72];
      line([[px, py], bend, [0, 0]], 0.108);
      line([bend, [-0.2, side * 0.42], [0.16, side * 0.87]], 0.048);
      line([[px, py], bend, [0, 0]], 0.025, accent);
      break;
    }
    case 'water':
      for (let n = 0; n < 4; n++) oval((v - 0.5) * 0.6, n * 0.18 - 0.3, 0.25 + 0.53 * v, 0.042, 0, ink, 1 - n * 0.19);
      break;
    case 'speed-lines':
      for (let n = 0; n < 6; n++) track(-0.8 + n * 0.31, 0.025 + 0.015 * n, ink, n % 2 ? 0.57 : 1);
      break;
    case 'knife':
      line(
        [
          [-0.41, 0.64],
          [0.57, -0.62],
        ],
        0.32
      );
      line(
        [
          [-0.48, 0.27],
          [0.22, -0.69],
        ],
        0.065
      );
      break;
    case 'bleed':
      oval(0, 0, 0.76, 0.76);
      for (let n = 0; n < 12; n++) {
        const a = (n * pi) / 6 + v;
        oval(0.74 * Math.cos(a), 0.74 * Math.sin(a), 0.28 * v + 0.06, 0.13, a, ink, 0.64);
      }
      break;
    case 'machine':
    case 'rounded':
    case 'spiked':
      c.fillStyle = ink;
      c.fill(cutout(tip, v), 'evenodd');
      break;
    case 'goat':
      drawGoat(c, ink, accent);
      break;
    case 'pepper':
      drawPepper(c);
      break;
    default:
      return false;
  }
  return true;
}
