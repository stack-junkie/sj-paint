import { hueSaturation } from './sj-effects.js';

export const controls = [['hue','Hue',180], ['saturation','Saturation',100], ['lightness','Lightness',100], ['curve','Midtones',100]];
export function adjustmentSettings(input) {
  const settings = {};
  for (const [key,,limit] of controls) {
    const value = input?.[key];
    if (!Number.isFinite(value) || Math.abs(value) > limit) throw new Error('Invalid adjustment layer.');
    settings[key] = value;
  }
  return Object.freeze(settings);
}

// Read the composite accumulated so far. An adjustment never changes the source layers or alpha.
export function adjust(ctx, box, settings, opacity = 1, mask = null) {
  if (!opacity) return;
  const {x,y,width,height} = box;
  const image = ctx.getImageData(x,y,width,height), pixels = image.data;
  const old = opacity < 1 || mask ? pixels.slice() : null;
  if (settings.hue || settings.saturation || settings.lightness) hueSaturation(image,settings);
  if (settings.curve) {
    const lut = new Uint8ClampedArray(256);
    for (let v=0; v<256; v++) lut[v] = v + settings.curve/100 * v * (1-v/255);
    for (let i=0; i<pixels.length; i++) if (i%4 !== 3) pixels[i] = lut[pixels[i]];
  }
  if (old) for (let i=0; i<pixels.length; i+=4) {
    const amount = opacity * (mask ? 1-mask[i+3]/255 : 1);
    for (let k=i; k<i+3; k++) pixels[k] = old[k]+(pixels[k]-old[k])*amount;
  }
  ctx.putImageData(image,x,y);
}

export function readPaths(input) {
  let remaining = 250000;
  const invalid = () => { throw new Error('Invalid vector lines. Use up to 10,000 lines and 250,000 points in a layer.'); };
  if (!Array.isArray(input) || input.length > 10000) invalid();
  return Object.freeze(input.map(path => {
    if (!path || !Array.isArray(path.points) || path.points.length < 2 || (remaining -= path.points.length) < 0 ||
        typeof path.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(path.color) ||
        !Number.isFinite(path.width) || path.width <= 0 || path.width > 65536) invalid();
    const points = path.points.map(p => {
      if (!Array.isArray(p) || p.length !== 2 || p.some(n => !Number.isFinite(n) || Math.abs(n)>1e7)) invalid();
      return Object.freeze([...p]);
    });
    return Object.freeze({color:path.color,width:path.width,points:Object.freeze(points)});
  }));
}

export function drawPaths(ctx, paths) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const {points,color,width} of paths) {
    ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.moveTo(...points[0]);
    for (let i=1; i<points.length; i++) ctx.lineTo(...points[i]);
    ctx.stroke();
  }
}

export function remapLines(layer, job, from) {
  if (!layer.paths) return layer;
  const {width,height,kind,angle,sx=0,sy=0} = job;
  const mx = job.scale ? job.baseWidth/from.width : 1, my = job.scale ? job.baseHeight/from.height : 1;
  function map([x,y]) {
    if (kind==='flip') return job.horizontal ? [width-x,y] : [x,height-y];
    if (kind==='rotate') {
      const a = angle*Math.PI/180, u=x-from.width/2, v=y-from.height/2;
      return [width/2+u*Math.cos(a)-v*Math.sin(a),height/2+u*Math.sin(a)+v*Math.cos(a)];
    }
    if (kind==='resize') return [x*mx+sx*y*my-Math.min(0,sx)*job.baseHeight,y*my+sy*x*mx-Math.min(0,sy)*job.baseWidth];
    return [x+job.dx,y+job.dy];
  }
  layer.paths = readPaths(layer.paths.map(p=>({...p,points:p.points.map(map),width:p.width*Math.sqrt(mx*my)})));
  const ctx = layer.canvas.getContext('2d');
  ctx.clearRect(0,0,layer.canvas.width,layer.canvas.height);
  drawPaths(ctx,layer.paths);
  return layer;
}

export function readLayerKind(layer,canvas) {
  if (layer.adjustment !== undefined) {
    if (layer.paths !== undefined) throw new Error('A layer cannot hold both lines and adjustments.');
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    return { adjustment:adjustmentSettings(layer.adjustment) };
  }
  if (layer.paths === undefined) return {};
  const paths = readPaths(layer.paths), ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawPaths(ctx,paths);
  return { paths };
}
