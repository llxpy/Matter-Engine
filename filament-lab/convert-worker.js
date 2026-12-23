// Each job runs in a short-lived worker so native allocations die with the job.
function cadGlb(meshes,root,format){
 const cad={version:1,format,unit:'mm',groups:[],parts:[]},owners=new Map();
 function visit(node,parent){
  const id=cad.groups.push({name:node.name||'',parent})-1;
  for(const index of node.meshes||[])owners.set(index,id);
  for(const child of node.children||[])visit(child,id);
 }
 if(root)visit(root,null);
 const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],bufferViews:[],accessors:[]},parts=[],colors=new Map();let size=0;
 function add(data,box){const i=doc.accessors.length;doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:data.byteLength});parts.push(data);size+=data.byteLength;doc.accessors.push({bufferView:i,componentType:box?5126:5125,count:data.length/(box?3:1),type:box?'VEC3':'SCALAR',...box});return i}
 for(const [index,m] of meshes.entries()){
  const p=Float32Array.from(m.attributes.position.array,x=>x*.001),min=[Infinity,Infinity,Infinity],max=min.map(x=>-x),idx=m.index.array;
  if(!idx.length)continue;
  p.forEach((v,i)=>{const j=i%3;min[j]=Math.min(min[j],v);max[j]=Math.max(max[j],v)});
  const attributes={POSITION:add(p,{min,max})};if(m.attributes.normal)attributes.NORMAL=add(Float32Array.from(m.attributes.normal.array),{});
  const faces=new Int32Array(idx.length/3).fill(-1),groups=new Map(),ranges=[];
  for(const [id,f] of (m.brep_faces||[]).entries())if(f.first>=0&&f.last>=f.first)faces.fill(id,f.first,f.last+1);
  for(let i=0;i<idx.length;i+=3){const face=faces[i/3],color=m.brep_faces?.[face]?.color||m.color||[.57,.64,.71],key=color.join();
   if(!colors.has(key)){colors.set(key,doc.materials.length);doc.materials.push({doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[...color.slice(0,3),1],metallicFactor:.12,roughnessFactor:.56}})}
   const id=colors.get(key);if(!groups.has(id))groups.set(id,[]);const group=groups.get(id),last=ranges.at(-1);
   if(last&&last[0]===face&&last[1]===id)last[3]++;else ranges.push([face,id,group.length/3,1]);
   group.push(idx[i],idx[i+1],idx[i+2]);
  }
  cad.parts.push({mesh:doc.meshes.length,group:owners.get(index)??null,name:m.name||'',min:min.map(x=>x*1000),max:max.map(x=>x*1000),triangles:idx.length/3,faces:m.brep_faces?.length||0,ranges});
  doc.scenes[0].nodes.push(doc.nodes.length);doc.nodes.push({name:m.name,mesh:doc.meshes.length});doc.meshes.push({primitives:Array.from(groups,([material,a])=>({material,attributes,indices:add(Uint32Array.from(a))}))});
 }
 if(!doc.nodes.length)throw Error('没有可显示的实体');doc.extras={matterCAD:cad};doc.buffers=[{byteLength:size}];
 const j=new TextEncoder().encode(JSON.stringify(doc)),len=(j.length+3)&~3,out=new ArrayBuffer(28+len+size);
 new Uint32Array(out,0,5).set([0x46546c67,2,out.byteLength,len,0x4e4f534a]);const bytes=new Uint8Array(out);bytes.fill(32,20,20+len);bytes.set(j,20);new Uint32Array(out,20+len,2).set([size,0x004e4942]);let offset=28+len;for(const a of parts){bytes.set(new Uint8Array(a.buffer),offset);offset+=a.byteLength}return out;
}
onmessage=async({data:{file,ext,sidecars}})=>{
 try{const bytes=new Uint8Array(await file.arrayBuffer());let out;
 const method={stp:'ReadStepFile',step:'ReadStepFile',iges:'ReadIgesFile',igs:'ReadIgesFile',brep:'ReadBrepFile'}[ext];
 if(method){importScripts('occt-import-js.js');const lib=await occtimportjs();const r=lib[method](bytes,{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:.15,angularDeflection:.35});if(!r.success)throw Error('CAD 实体读取失败');out=cadGlb(r.meshes,r.root,ext)}
 else{importScripts('assimpjs.js');const lib=await assimpjs(),list=new lib.FileList();list.AddFile(file.name,bytes);for(const f of sidecars)list.AddFile(f.name,new Uint8Array(await f.arrayBuffer()));const result=lib.ConvertFileList(list,'glb2');if(!result.IsSuccess()||!result.FileCount())throw Error('网格转换失败');out=Uint8Array.from(result.GetFile(0).GetContent()).buffer}
 postMessage({out},[out]);
 }catch(e){postMessage({error:String(e.message||e).slice(0,160)})}
};
