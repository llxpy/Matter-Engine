export const labels=['主视','后视','左视','右视','俯视','仰视'];
export function sample(){
 const rows=fn=>Array.from({length:16},(_,j)=>Array.from({length:16},(_,i)=>+fn(i,15-j)).join(''));
 const front=rows((x,y)=>y<3||((x<4||x>=12)&&y<12)||y>=12);
 const side=rows((z,y)=>y<3||(z>=4&&z<12));
 const top=rows((x,z)=>!(x>=6&&x<10&&z>=1&&z<3));
 const mirror=a=>a.map(s=>[...s].reverse().join(''));
 return {pitch:5,views:[front,mirror(front),side,mirror(side),top,[...top].reverse()]};
}
export function reconstruct({pitch,views}){
 if(!Number.isFinite(pitch)||pitch<.01||pitch>1000||!Array.isArray(views)||views.length!==6||!views.every(v=>Array.isArray(v)&&v.length===16&&v.every(s=>typeof s==='string'&&/^[01]{16}$/.test(s))))throw Error('需要六组 16 × 16 二值轮廓及有效格距');
 const cells=new Set(),out=views.map(()=>new Uint8Array(256));
 const key=(x,y,z)=>x+32*y+1024*z;
 const project=(x,y,z)=>[[x,15-y],[15-x,15-y],[z,15-y],[15-z,15-y],[x,z],[x,15-z]];
 for(let z=0;z<16;z++)for(let y=0;y<16;y++)for(let x=0;x<16;x++){
  if(project(x,y,z).every(([i,j],k)=>views[k][j][i]==='1'))cells.add(key(x,y,z));
 }
 const p=[],n=[],max=[-Infinity,-Infinity,-Infinity],min=max.map(()=>Infinity);
 for(const id of cells){const xyz=[id%32,(id>>5)%32,id>>10];project(...xyz).forEach(([i,j],k)=>out[k][16*j+i]=1);
 for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
 if(cells.has(id+sign*[1,32,1024][axis]))continue;
 const normal=[0,0,0];normal[axis]=sign;
 for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){
 const offset=normal.slice();offset[(axis+1)%3]=sign*a;offset[(axis+2)%3]=b;
 xyz.forEach((v,i)=>{const t=(v-7.5+offset[i]/2)*pitch/1000;p.push(t);min[i]=Math.min(min[i],t);max[i]=Math.max(max[i],t)});n.push(...normal);
 }
 }}
 const missing=out.map((v,k)=>Array.from(v,(a,i)=>Number(views[k][i>>4][i%16])!==a));
 return {missing,count:cells.size,bytes:cells.size?pack(p,n,min,max,{pitch,views}):null};
}
function pack(p,n,min,max,source){
 const bin=new Float32Array([...p,...n]);const doc={asset:{version:'2.0'},extras:{sixViews:source},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[.47,.58,.69,1],metallicFactor:.72,roughnessFactor:.32}}],buffers:[{byteLength:bin.byteLength}],bufferViews:[0,1].map(i=>({buffer:0,byteOffset:i*p.length*4,byteLength:p.length*4})),accessors:[0,1].map(i=>({bufferView:i,componentType:5126,count:p.length/3,type:'VEC3',...(i?{}:{max,min})}))};
 const json=new TextEncoder().encode(JSON.stringify(doc)),len=(json.length+3)&~3,out=new ArrayBuffer(28+len+bin.byteLength);
 new Uint32Array(out,0,5).set([0x46546c67,2,out.byteLength,len,0x4e4f534a]);const j=new Uint8Array(out,20,len);j.fill(32);j.set(json);new Uint32Array(out,20+len,2).set([bin.byteLength,0x004e4942]);new Float32Array(out,28+len).set(bin);return out;
}
