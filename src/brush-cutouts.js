// Cutout tips: sets of solid silhouettes. Each stamp is one of the set, so stamps that overlap grow into a new outline.
const { PI, cos, sin } = Math, TAU = PI * 2;

/** The corners of a shape that swings between radii, starting at angle `turn`. */
const burst = (radii, turn = 0) => radii.map((r, i) => [cos(turn + i * TAU / radii.length) * r, sin(turn + i * TAU / radii.length) * r]);
const times = (n, radii) => Array.from({ length: n }, () => radii).flat();
const poly = (...points) => path => { points.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y)); path.closePath(); };
const disc = (x, y, r, ry = r, turn = 0) => path => { path.moveTo(x + cos(turn) * r, y + sin(turn) * r); path.ellipse(x, y, r, ry, turn, 0, TAU); };
const box = (x, y, width, height, r = 0) => path => path.roundRect(x, y, width, height, r);
/** A closed outline that runs in curves through the middles between its corners. */
const soft = (...points) => path => {
  const middle = i => { const [ax, ay] = points[i % points.length], [bx, by] = points[(i + 1) % points.length]; return [(ax + bx) / 2, (ay + by) / 2]; };
  path.moveTo(...middle(0));
  for (let i = 1; i <= points.length; i++) path.quadraticCurveTo(...points[i % points.length], ...middle(i));
  path.closePath();
};

// A part that lies inside another is a hole. Parts beside each other must not overlap.
const SETS = {
  machine: [
    [poly(...burst(times(10, [.95, .95, .74, .74]))), disc(0, 0, .3)],
    [box(-.95, -.28, 1.9, .56, .1), disc(-.68, 0, .12), disc(.68, 0, .12), box(-.35, -.09, .7, .18)],
    [poly([-.8, -.8], [.1, -.8], [.1, -.35], [.8, -.35], [.8, .2], [.35, .2], [.35, .8], [-.8, .8]), box(-.55, -.1, .55, .55)],
    [poly(...burst(times(6, [.9]))), poly(...burst(times(6, [.45]), PI / 6))],
    [poly([-.95, -.5], [-.45, -.5], [-.45, -.22], [.45, -.22], [.45, -.5], [.95, -.5], [.95, .5], [.45, .5], [.45, .22], [-.45, .22], [-.45, .5], [-.95, .5])],
    [poly([-.9, .55], [-.5, -.6], [.5, -.6], [.9, .55]), box(-.45, .05, .25, .25), box(-.12, .05, .25, .25), box(.2, .05, .25, .25)],
    [disc(0, 0, .8), box(-.5, -.1, 1, .2), disc(0, .45, .1), disc(0, -.45, .1)],
    [box(-.22, -.95, .44, 1.9), box(-.85, -.65, .55, .3), box(.3, -.1, .55, .3), box(-.85, .4, .55, .3)],
  ],
  rounded: [
    [disc(0, 0, .85, .6)],
    [soft([-1, -.6], [.1, -1.1], [1.1, -.3], [.5, .6], [.3, 1.1], [-1, .8])],
    [soft([-1.2, -.5], [-.2, -.5], [.3, -1.1], [1.1, -.6], [1, .6], [.1, .4], [-.4, 1.1], [-1.2, .6])],
    [box(-.9, -.4, 1.8, .8, .4), disc(.5, 0, .2)],
    [disc(0, 0, .8), disc(.18, -.1, .42)],
    [soft([-.9, -1.1], [.9, -1.1], [1, .1], [.1, .1], [.1, 1.2], [-1, 1.2])],
    [box(-.75, -.75, 1.5, 1.5, .5), box(-.3, -.3, .6, .6, .22)],
    [soft([-1.1, .7], [-.8, -1], [0, .2], [.8, -1], [1.1, .7], [0, 1.3])],
  ],
  spiked: [
    [poly(...burst([.95, .2, .6, .25, .85, .18, .5, .28, .9, .22]))],
    [poly([-.95, .1], [-.1, -.22], [.95, -.6], [.15, .12], [.4, .75], [-.12, .25])],
    [poly([-.15, -.95], [.2, -.2], [.9, .3], [.05, .2], [-.5, .9], [-.3, .1], [-.85, -.35])],
    [poly(...burst(times(7, [.92, .4]), .2))],
    [poly([-.95, -.12], [.3, -.3], [.95, 0], [.3, .3], [-.95, .12], [-.35, 0])],
    [poly([-.7, -.7], [0, -.28], [.75, -.85], [.35, -.05], [.95, .55], [.1, .3], [-.35, .95], [-.28, .18], [-.95, .1], [-.4, -.15])],
    [poly([-.85, .55], [-.6, -.1], [-.4, .3], [-.12, -.8], [.12, .25], [.4, -.95], [.5, .3], [.85, -.2], [.8, .6], [0, .8])],
    [poly(...burst([.95, .12, .95, .12, .95, .12], PI / 2))],
  ],
};
/** The cutout tips as [id, label]. */
export const CUTOUT_TIPS = [['machine', 'Machine parts'], ['rounded', 'Rounded cutouts'], ['spiked', 'Spiked cutouts']];

const paths = new Map();
/** The silhouette of a set that `chance`, from 0 to 1, picks, as a path in a box from -1 to 1. Fill it with the even-odd rule. */
export function cutout(tip, chance) {
  let set = paths.get(tip);
  if (!set) paths.set(tip, set = SETS[tip].map(parts => { const path = new Path2D(); for (const draw of parts) draw(path); return path; }));
  return set[Math.min(set.length - 1, Math.floor(chance * set.length))];
}
