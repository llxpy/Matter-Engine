// Conservative sphere/frustum test for the editor's fixed 35 degree vertical lens.
export function residentSet(nodes,boxes,actor,eye,limit=128){
 const unit=v=>{const len=Math.hypot(...v);return v.map(x=>x/len)};
 const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
 const f=unit([-eye[0],.05-eye[1],-eye[2]]),r=unit([-f[2],0,f[0]]);
 const u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
 const ty=Math.tan(35*Math.PI/360),tx=ty*16/9,visible=[];
 nodes.forEach((n,i)=>{
  if(n.id===actor.id)return;
  const v=n.xyz.map((x,k)=>x-eye[k]),z=dot(v,f),radius=Math.hypot(...boxes[i].half)*n.scale;
  if(z+radius<.1||z-radius>40||Math.abs(dot(v,r))>z*tx+radius*Math.hypot(1,tx)||Math.abs(dot(v,u))>z*ty+radius*Math.hypot(1,ty))return;
  visible.push({n,d:dot(v,v)});
 });
 visible.sort((a,b)=>a.d-b.d);
 return {active:[actor,...visible.slice(0,limit-1).map(x=>x.n)],deferred:Math.max(0,visible.length-limit+1)};
}
