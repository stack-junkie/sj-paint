// A location on a polyline is a segment index plus a fraction along it.
const at = (points,t) => {
  const i=Math.min(points.length-2,Math.floor(t)), a=points[i], b=points[i+1];
  return [a[0]+(b[0]-a[0])*(t-i),a[1]+(b[1]-a[1])*(t-i)];
};
export function nearest(paths,[x,y],radius) {
  let best = null;
  paths.forEach(({points,width},index) => {
    for (let i=0; i<points.length-1; i++) {
      const [a,b]=points[i], dx=points[i+1][0]-a, dy=points[i+1][1]-b;
      const t=i+Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
      const [u,v]=at(points,t), distance=Math.hypot(x-u,y-v);
      if (distance<=radius+width/2 && distance<=(best?.distance??Infinity)) best={index,t,distance};
    }
  });
  return best;
}
export function cutLine(paths,{index,t}) {
  const path=paths[index], p=path.points, end=p.length-1;
  let left=0, right=end, budget=10000000;
  for (let i=0; i<end; i++) {
    const [x,y]=p[i], dx=p[i+1][0]-x, dy=p[i+1][1]-y;
    for (const other of paths) if (other!==path) {
      const q=other.points;
      for (let j=1; j<q.length; j++) {
        if (--budget<0) throw new Error('Too many intersections to check. Split the drawing into more layers.');
        const [u,v]=q[j-1], a=q[j][0]-u, b=q[j][1]-v, det=dx*b-dy*a;
        if (!det) continue;
        const s=((u-x)*b-(v-y)*a)/det, r=((u-x)*dy-(v-y)*dx)/det;
        if (s<0 || s>1 || r<0 || r>1) continue;
        const hit=i+s;
        if (hit<=t) left=Math.max(left,hit);
        else right=Math.min(right,hit);
      }
    }
  }
  const pieces=[];
  if (left>0) pieces.push({...path,points:[...p.slice(0,Math.ceil(left)),at(p,left)]});
  if (right<end) pieces.push({...path,points:[at(p,right),...p.slice(Math.floor(right)+1)]});
  return [...paths.slice(0,index),...pieces,...paths.slice(index+1)];
}
