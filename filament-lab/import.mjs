import {reconstruct} from './hull.mjs';
import {inspectGLB} from './backend.mjs';
import {compile} from './mvk.mjs';
import {profile} from './dxf.mjs';
const $=id=>document.getElementById(id),frame=document.querySelector('iframe'),panel=$('panel'),limit=128*1024**2;
const ext=f=>f.name.split('.').pop().toLowerCase();let pending=0,total=0,selected=null,chain=Promise.resolve(),url,seq=0,worker;
function convert(file,type,sidecars){return new Promise((resolve,reject)=>{
 const w=worker=new Worker('convert-worker.js');const done=(error,out)=>{clearTimeout(timer);w.terminate();worker=null;error?reject(Error(error)):resolve(out)};
 const timer=setTimeout(()=>done('转换超时，请简化模型'),120000);w.onerror=e=>done(e.message||'转换组件异常');w.onmessage=e=>done(e.data.error,e.data.out);w.postMessage({file,ext:type,sidecars});
})}
async function read(f,batch){
 if(!f.size||f.size>limit)throw Error('空文件或超过 128 MiB');let type=ext(f);
 const head=new Uint8Array(await f.slice(0,1024).arrayBuffer()),txt=new TextDecoder().decode(head).trimStart();
 if(txt.startsWith('glTF'))type='glb';else if(txt.startsWith('ISO-10303-21'))type='step';else if(txt.startsWith('%PDF-'))type='pdf';else if(/^AC10\d{2}/.test(txt))type='dwg';else if(head[0]===137&&txt.slice(1,4)==='PNG')type='png';else if(head[0]===255&&head[1]===216)type='jpg';
 if(['dwg','prt','sldprt'].includes(type)||/\.prt\.\d+$/i.test(f.name))throw Error(type==='dwg'?'DWG 未接入，请另存为 DXF 半剖面或 PDF':'专有 CAD 格式，请另存为 STEP');
 if(['png','jpg','jpeg','svg','pdf'].includes(type))return {page:type==='pdf'?'pdf':'image',file:f,label:'仅预览 · '+type.toUpperCase()};
 if(type==='mtl')return {page:'aux',file:f,label:'OBJ 附件 · 需同批导入'};
 if(['mvk','txt','dxf','json'].includes(type)){
 if(type==='dxf'&&f.size>4194304||['mvk','txt'].includes(type)&&f.size>16384)throw Error('超出对应工作台大小限制');
 const text=await f.text();if(type==='json'){const a=JSON.parse(text);if(a?.version===2&&Array.isArray(a.nodes)&&Array.isArray(a.assets))return {page:'scene',input:'project',file:f,label:'场景工程'};if(a?.views?.length===6&&f.size<=65536){reconstruct(a);return {page:'six',input:'file',file:f,label:'六视图轮廓'}};throw Error('不是 Matter 工程或六视图 JSON')}
 compile(type==='dxf'?profile(text,7850):text);return {page:'vector',input:type==='dxf'?'dxf':'file',file:f,label:type==='dxf'?'DXF 半剖面 · 默认密度 7850':'MVK 参数定义'};
 }
 if(!['glb','step','stp','igs','iges','brep','stl','obj','fbx'].includes(type))throw Error('暂不支持这种文件');
 const aux=type==='obj'?batch.filter(a=>['mtl','png','jpg','jpeg'].includes(ext(a))):[];
 if(aux.reduce((v,a)=>v+a.size,0)>limit)throw Error('关联文件过大');
 const buf=type==='glb'?await f.arrayBuffer():await convert(f,type,aux);if(buf.byteLength>limit)throw Error('转换后超出工作台上限');const meta=inspectGLB(buf);
 return {page:'workspace',input:'file',file:type==='glb'?f:new File([buf],f.name+'.glb'),label:`${meta.meshes} 网格 · ${meta.materials} 材质`,model:true,cad:meta.cad};
}
function button(name,action){const b=document.createElement('button');b.textContent=name;b.onclick=action;panel.append(b)}
function cadPanel(cad){
 const {parts,groups}=cad;
 if(!Array.isArray(parts)||!Array.isArray(groups)||!parts.length||!parts.every(p=>p&&[p.min,p.max].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite))))return;
 const dims=(lo,hi)=>hi.map((x,i)=>Number((x-lo[i]).toFixed(2))).join(' × ')+' mm';
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 for(const p of parts)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p.min[i]);hi[i]=Math.max(hi[i],p.max[i])}
 const box=document.createElement('div');box.id='cad';box.hidden=true;
 button('装配信息 · '+parts.length+' 网格',()=>box.hidden=!box.hidden);
 const summary=document.createElement('small');summary.textContent='整体包围盒 XYZ（近似）　'+dims(lo,hi);panel.append(summary);
 const filter=document.createElement('input');filter.placeholder='按名称或编号筛选';box.append(filter);
 const list=document.createElement('div');box.append(list);panel.append(box);
 function refresh(){list.replaceChildren();for(const p of parts){
  let id=p.group;const path=[];
  for(let depth=0;depth<64&&Number.isInteger(id)&&groups[id];depth++){const g=groups[id];if(g.name)path.unshift(g.name);id=g.parent}
  if(p.name&&p.name!==path.at(-1))path.push(p.name);
  const name='#'+(p.mesh+1)+'　'+(path.join(' / ')||'未命名网格');
  if(!name.toLowerCase().includes(filter.value.trim().toLowerCase()))continue;
  const item=document.createElement('div'),info=document.createElement('small');item.textContent=name;info.textContent=dims(p.min,p.max)+'　·　'+p.faces+' 面记录　·　'+p.triangles+' 三角形';item.append(info);list.append(item);
 }if(!list.childElementCount)list.textContent='没有匹配项'}
 filter.oninput=refresh;refresh();
}
function close(){++seq;frame.src='about:blank';frame.style.display='none';panel.replaceChildren();if(url)URL.revokeObjectURL(url);url=null;selected?.btn.classList.remove('selected');selected=null}
async function show(row,page=row.page){
 if(selected&&['scene','vector','six'].includes(selected.opened)&&!confirm('切换将关闭当前工作台，请先保存修改。继续？'))return;
 close();const token=seq;selected=row;row.opened=page;row.btn.classList.add('selected');$('empty').hidden=true;panel.hidden=false;$('msg').textContent='';
 if(!page||page==='aux'){panel.textContent=row.note.textContent;return}
 if(['pdf','image'].includes(page)){const el=document.createElement(page==='pdf'?'object':'img');url=URL.createObjectURL(row.file);if(page==='pdf'){el.type='application/pdf';el.data=url}else{el.src=url;el.onerror=()=>{$('msg').textContent='图片无法解码'}}panel.append(el);return}
 if(row.model){button('下载 GLB',()=>{const a=document.createElement('a');a.download=row.file.name;a.href=URL.createObjectURL(row.file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)});button(page==='scene'?'返回预览':'送入场景',()=>show(row,page==='scene'?'workspace':'scene'))}
 if(row.cad&&page==='workspace')cadPanel(row.cad);
 frame.hidden=false;frame.style.display='block';frame.style.height=row.model?'calc(100% - 76px)':'100%';const dest=page+'.html?job='+token;frame.src=dest;
 const stop=Date.now()+45000;
 while(token===seq&&Date.now()<stop){await new Promise(ok=>setTimeout(ok,100));if(token!==seq)return;const doc=frame.contentDocument;if(!doc||!doc.URL.endsWith('/'+dest))continue;
 const ready={workspace:'name',scene:'stats',vector:'metrics',six:'stats'}[page];const el=doc.getElementById(ready);if(page==='workspace'?doc.getElementById('file')?.dataset.ready!=='yes':!el?.textContent)continue;
 const input=doc.getElementById(row.input),win=doc.defaultView,dt=new win.DataTransfer();dt.items.add(new win.File([row.file],row.file.name,{type:row.file.type}));input.files=dt.files;input.dispatchEvent(new win.Event('change',{bubbles:true}));return}
 if(token===seq)$('msg').textContent='工作台启动超时，请检查硬件加速';
}
function add(files){const batch=Array.from(files);for(const f of batch){const btn=document.createElement('button'),note=document.createElement('small'),row={btn,note};btn.textContent=f.name;btn.append(note);btn.disabled=true;note.textContent='排队中';$('queue').append(btn);pending++;total++;$('clear').disabled=true;
 chain=chain.then(async()=>{note.textContent='正在识别…';$('progress').textContent=`剩余 ${pending} / ${total}`;
 try{Object.assign(row,await read(f,batch));note.textContent=row.label;if(!selected&&row.page!=='aux')show(row)}catch(e){note.textContent=e.message;btn.classList.add('fail')}
 finally{btn.onclick=()=>show(row);btn.disabled=false;pending--;$('clear').disabled=!!pending;$('progress').textContent=`已处理 ${total-pending} / ${total}`}})
}}
$('clear').onclick=()=>{if(selected&&!confirm('关闭工作台并清空列表？请先保存修改。'))return;close();$('queue').replaceChildren();total=0;$('progress').textContent='等待文件';$('empty').hidden=false;$('msg').textContent=''};
$('choose').onclick=$('drop').onclick=()=>$('files').click();$('files').onchange=e=>{add(e.target.files);e.target.value=''};
window.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')};window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');add(e.dataTransfer.files)};
