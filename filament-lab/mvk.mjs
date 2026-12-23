// MVK 01: axial sections, dimensions in mm. The mesh is only a derived asset.
export function compile(source){
 if(typeof source!=='string'||source.length>4096)throw Error('定义过长');
 const sections=[],vars=new Map();let bore,density;
 const value=s=>{const v=vars.get(s)??(/^(?:\d+\.?\d*|\.\d+)$/.test(s)?Number(s):NaN);if(!(v>=.001&&v<=100000))throw Error('无效尺寸或未定义变量：'+s);return v};
 for(const line of source.split(/[;；\n]/)){
  const t=line.trim();if(!t)continue;
  const [op,a,b,...more]=t.split(/\s+/);if(more.length)throw Error('多余参数：'+t);
  if(op==='变量'&&/^[\p{L}_][\p{L}_0-9]*$/u.test(a)&&!vars.has(a))vars.set(a,value(b));
  else if(op==='轴段'&&sections.length<64)sections.push([value(a)/2,value(b)]);
  else if(op==='通孔'&&!b&&bore===undefined)bore=value(a)/2;
  else if(op==='密度'&&!b&&density===undefined)density=value(a);
  else throw Error('无法解析或重复定义：'+t);
 }
 if(!sections.length||!bore||!density)throw Error('需要轴段、通孔和密度');
 if(sections.some(([r])=>r<=bore))throw Error('孔径必须小于每段外径');
 const height=sections.reduce((s,[,h])=>s+h,0),radius=Math.max(...sections.map(([r])=>r));
 const volume=sections.reduce((s,[r,h])=>s+Math.PI*(r*r-bore*bore)*h,0);
 return {source,sections,bore,density,height,radius,volume,kg:volume*density/1e9};
}
export function mesh(part,segments=128){
 const {sections,bore,height,radius,source}=part;
 const p=[],n=[];let y=-height/2;
 // Walk the section counterclockwise in (radius, height), then sweep around Y.
 const path=[[bore,y]];for(const [r,h] of sections){path.push([r,y]);y+=h;path.push([r,y])}path.push([bore,y],path[0]);
 for(let i=1;i<path.length;i++){
  const [a,b]=path[i-1],[c,d]=path[i],len=Math.hypot(c-a,d-b);if(!len)continue;
  for(let k=0;k<segments;k++)for(const [end,j] of [[0,k],[1,k],[1,k+1],[0,k],[1,k+1],[0,k+1]]){
   const t=2*Math.PI*(j%segments)/segments,x=Math.cos(t),z=Math.sin(t),r=end?c:a;
   p.push(r*x/1000,(end?d:b)/1000,r*z/1000);n.push((d-b)*x/len,(a-c)/len,(d-b)*z/len);
  }
 }
 const bin=new Float32Array([...p,...n]),max=[radius,height/2,radius].map(x=>x/1000);
 const doc={asset:{version:'2.0'},extras:{mvk1:source},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[.47,.58,.69,1],metallicFactor:.72,roughnessFactor:.32}}],buffers:[{byteLength:bin.byteLength}],bufferViews:[0,1].map(i=>({buffer:0,byteOffset:i*p.length*4,byteLength:p.length*4})),accessors:[0,1].map(i=>({bufferView:i,componentType:5126,count:p.length/3,type:'VEC3',...(i?{}:{max,min:max.map(x=>-x)})}))};
 const json=new TextEncoder().encode(JSON.stringify(doc)),len=(json.length+3)&~3,out=new ArrayBuffer(28+len+bin.byteLength);
 new Uint32Array(out,0,5).set([0x46546c67,2,out.byteLength,len,0x4e4f534a]);const j=new Uint8Array(out,20,len);j.fill(32);j.set(json);new Uint32Array(out,20+len,2).set([bin.byteLength,0x004e4942]);new Float32Array(out,28+len).set(bin);return out;
}
