import {build} from './solid.mjs';
export function measure(mesh){
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),sum=[0,0,0];let volume=0;
 for(const f of mesh.faces){const [x,y,z,u,v,w,a,b,c]=f.slice(3),dv=(x*(v*c-w*b)+y*(w*a-u*c)+z*(u*b-v*a))/6;
 volume+=dv;for(let i=0;i<3;i++){const p=f[i+3],q=f[i+6],r=f[i+9];lo[i]=Math.min(lo[i],p,q,r);hi[i]=Math.max(hi[i],p,q,r);sum[i]+=dv*(p+q+r)/4}}
 return {lo,hi,center:sum.map(v=>v/volume)}
}
export function evaluate(doc,previous=[]){
 if(doc?.version===1)doc={version:2,parts:[doc],active:0};
 if(doc?.version!==2||!Array.isArray(doc.parts)||doc.parts.length>64||!Number.isInteger(doc.active)||doc.active<0||doc.active>=Math.max(1,doc.parts.length))throw Error('工程版本或实体索引无效');
 const parts=[],meshes=[];let total=0;
 for(const raw of doc.parts){const p={density:2.7,dx:0,dy:0,dz:0,...raw};
 if(![p.dx,p.dy,p.dz,p.density].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e5)||p.density<=0||!Array.isArray(p.holes)||p.holes.length>64||p.holes.some(h=>![h.x,h.y,h.d].every(Number.isFinite)||h.d<.1))throw Error('实体位置、密度或孔参数无效');
 const {density,dx,dy,dz,...geometry}=p;geometry.holes=p.holes.filter(h=>!h.off);geometry.pattern=p.pattern&&!p.patternOff;
 const signature=JSON.stringify(geometry);let mesh=previous.find(x=>x.signature===signature);
 if(!mesh){mesh=build(geometry);Object.assign(mesh,measure(mesh),{signature})}
 total+=mesh.faces.length;if(total>300000)throw Error('工程超过 30 万三角面');parts.push(p);meshes.push(mesh)}
 return {doc:{version:2,parts,active:doc.active},meshes}
}
export function sceneGeometry(doc,meshes){const faces=[],lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),ranges=[];
 for(const [i,p] of doc.parts.entries()){const offset=[p.dx,p.dy,p.dz],mesh=meshes[i];ranges.push([faces.length*3,mesh.faces.length*3]);for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],mesh.lo[j]+offset[j]);hi[j]=Math.max(hi[j],mesh.hi[j]+offset[j])}
 for(const f of mesh.faces)faces.push(f.map((x,j)=>j<3?x:x+offset[j%3]))}
 return {faces,ranges,center:lo.map((x,i)=>(x+hi[i])/2),size:Math.hypot(...lo.map((x,i)=>hi[i]-x))}}
export function arcPoints(a,b,bulge){if(!bulge)return [a];const [x,y]=a,dx=b[0]-x,dy=b[1]-y,k=(1-bulge**2)/(4*bulge),cx=x+dx/2-dy*k,cy=y+dy/2+dx*k,angle=4*Math.atan(bulge),n=Math.ceil(Math.abs(angle)*18);return Array.from({length:n},(_,i)=>{const t=i*angle/n,c=Math.cos(t),s=Math.sin(t);return [cx+(x-cx)*c-(y-cy)*s,cy+(y-cy)*c+(x-cx)*s]})}
