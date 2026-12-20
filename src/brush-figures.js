// Figures that are drawn whole with every stamp, in a box from -1 to 1 with up at -1.
const TAU = Math.PI * 2;

const path = draw => { let made; return () => { if (!made) draw(made = new Path2D()); return made; }; };
const closed = ([start, ...lines]) => path(p => { p.moveTo(...start); for (const points of lines) points.length === 2 ? p.lineTo(...points) : points.length === 4 ? p.quadraticCurveTo(...points) : p.bezierCurveTo(...points); p.closePath(); });

// A goat that stands and looks to the right.
const BODY = closed([[-.8, -.24], [-.95, -.44], [-.9, -.55, -.74, -.37], [-.3, -.27, .16, -.32], [.36, -.38, .45, -.64], [.5, -.76, .62, -.72], [.9, -.47], [.98, -.39, .89, -.35], [.82, -.31, .72, -.35], [.76, -.2, .66, -.06], [.64, -.24, .6, -.32], [.6, -.06, .47, .16],
  [.43, .44], [.43, .84], [.46, .93], [.3, .93], [.31, .46], [.24, .33], [.17, .84], [.2, .93], [.04, .93], [.08, .31], [-.16, .39, -.4, .25], [-.42, .45], [-.35, .64], [-.37, .84], [-.33, .93], [-.49, .93], [-.48, .66], [-.59, .4], [-.68, .5], [-.71, .66], [-.67, .93], [-.83, .93], [-.84, .63], [-.79, .32], [-.93, .03, -.8, -.24]]);
const HORNS = closed([[.57, -.7], [.52, -1.04, .1, -1.06, .05, -.66], [.16, -.88, .38, -.86, .43, -.62]]);
const EAR = closed([[.47, -.6], [.36, -.65, .25, -.5], [.4, -.46, .5, -.53]]);
export function drawGoat(c, ink, accent) {
  c.fillStyle = ink;
  for (const part of [BODY, HORNS, EAR]) c.fill(part());
  c.strokeStyle = c.fillStyle = accent; c.lineWidth = .028;
  c.beginPath(); c.arc(.67, -.58, .035, 0, TAU); c.fill();
  // Rings on the horns, the edge of the ear and the folds of the legs.
  for (const [ax, ay, bx, by] of [[.42, -.9, .39, -.79], [.31, -.95, .29, -.84], [.2, -.92, .22, -.82], [.5, -.8, .45, -.72]]) { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
  for (const [ax, ay, mx, my, bx, by] of [[.27, -.52, .4, -.45, .51, -.52], [.44, .2, .3, .22, .24, .04], [-.42, .22, -.56, .16, -.56, -.06]]) { c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(mx, my, bx, by); c.stroke(); }
}

// A red chili pepper. It has its own colors.
const POD = closed([[.0, -.42], [-.02, -.74, .68, -.76, .68, -.36], [.7, .3, .06, .9, -.86, .92], [-.3, .66, 0, .22, 0, -.42]]);
const SHADE = closed([[.5, -.5], [.6, .24, .02, .78, -.86, .92], [.06, .9, .7, .3, .68, -.36]]);
const GLOSS = closed([[.13, -.32], [.24, -.4, .25, -.28], [.24, .12, .02, .42], [-.04, .48, -.03, .4], [.13, .1, .13, -.32]]);
const CAP = closed([[-.05, -.36], [.04, -.68, .3, -.7], [.64, -.72, .74, -.32], [.62, -.48, .54, -.3], [.46, -.46, .37, -.28], [.27, -.46, .17, -.28], [.09, -.46, -.05, -.36]]);
const STEM = closed([[.25, -.66], [.28, -.86, .12, -.93], [.17, -1.02, .24, -1], [.44, -.92, .42, -.66]]);
export function drawPepper(c) {
  for (const [part, color] of [[POD, '#d9232b'], [SHADE, '#a3131f'], [GLOSS, '#ff9a86'], [STEM, '#4d7a2c'], [CAP, '#3f8f34']]) { c.fillStyle = color; c.fill(part()); }
  c.strokeStyle = '#7fc25a'; c.lineWidth = .035; c.beginPath(); c.moveTo(.08, -.5); c.quadraticCurveTo(.2, -.62, .36, -.62); c.stroke();
}
