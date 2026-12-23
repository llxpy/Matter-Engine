// Closed, homogeneous blocks. Face indices are -X,+X,-Y,+Y,-Z,+Z.
export function material(bytes){
 const len=new DataView(bytes).getUint32(12,true);
 const m=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len))).extras?.matterBlock;
 if(!m)return null;if(m.tint!==undefined&&!/^#[0-9a-f]{6}$/i.test(m.tint))throw Error('颜色无效');
 if(!Array.isArray(m.shape)||m.shape.length!==3||Math.max(...m.shape)!==1||!m.shape.every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(m.density)||m.density<=0||!Number.isInteger(m.faces)||m.faces<0||m.faces>63)throw Error('材料参数无效');return m;
}
export function block(m){
 const rgb=m.tint?m.tint.slice(1).match(/../g).map(x=>(parseInt(x,16)/255)**2.2):[.12,.39,.46];
 const vertices=[],normals=[],colors=[];
 for(let face=0;face<6;face++){
  const axis=face>>1,sign=face%2?1:-1;
  for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){
   const n=[0,0,0];n[axis]=sign;const p=n.slice();p[(axis+1)%3]=a*sign;p[(axis+2)%3]=b;
   vertices.push(...p.map((x,i)=>x*m.shape[i]));normals.push(...n);colors.push(...((m.faces>>face)&1?[.98,.36,.075]:rgb));
  }
 }
 const bin=new Float32Array([...vertices,...normals,...colors]);
 const doc={asset:{version:'2.0'},extras:{matterBlock:m},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2}}]}],buffers:[{byteLength:bin.byteLength}],bufferViews:[0,1,2].map(i=>({buffer:0,byteOffset:i*432,byteLength:432})),accessors:[0,1,2].map(i=>({bufferView:i,componentType:5126,count:36,type:'VEC3',...(i?{}:{min:m.shape.map(x=>-x),max:m.shape})}))};
 const json=new TextEncoder().encode(JSON.stringify(doc)),len=(json.length+3)&~3,out=new ArrayBuffer(28+len+bin.byteLength);
 new Uint32Array(out,0,5).set([0x46546c67,2,out.byteLength,len,0x4e4f534a]);const j=new Uint8Array(out,20,len);j.fill(32);j.set(json);new Uint32Array(out,20+len,2).set([bin.byteLength,0x004e4942]);new Float32Array(out,28+len).set(bin);return out;
}
export function mass(n,m){return m?m.shape.reduce((v,x)=>v*2*x*n.scale,m.density):0}
export function split(n,m,axis,force){
 const h=m.shape.map(x=>x*n.scale),area=4*h[(axis+1)%3]*h[(axis+2)%3];
 if(!Number.isFinite(force)||force<area*1000)throw Error(`载荷不足 · 需要 ${Math.ceil(area*1000)} N`);
 if(h[axis]<.01)throw Error('已达到最小切分尺寸');
 h[axis]/=2;const scale=Math.max(...h);
 return [-1,1].map(sign=>({xyz:n.xyz.map((x,i)=>i===axis?x+sign*(h[i]+.065):x),scale,material:{...m,shape:h.map(x=>x/scale),faces:m.faces|(1<<(axis*2+(sign<0?1:0)))}}));
}
export function pick(boxes,origin,dir){let hit=null;
 for(const box of boxes){let near=-Infinity,far=Infinity,face;
 for(let i=0;i<3;i++){
 if(Math.abs(dir[i])<1e-9){if(origin[i]<box.min[i]||origin[i]>box.max[i])far=-Infinity;continue}
 const a=(box.min[i]-origin[i])/dir[i],b=(box.max[i]-origin[i])/dir[i];if(Math.min(a,b)>near){near=Math.min(a,b);face=2*i+(dir[i]<0?1:0)}far=Math.min(far,Math.max(a,b))}
 if(near>=0&&near<=far&&(!hit||near<hit.near))hit={near,face,id:box.id};
 }return hit;
}
