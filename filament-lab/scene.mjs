import {parse,requestModel,validate} from './commands.mjs';
import {material,block,mass,split,pick} from './material.mjs';
import {residentSet} from './residency.mjs';
import {createBackend,inspectGLB} from './backend.mjs';
const $=id=>document.getElementById(id),canvas=$('view'),uid=()=>crypto.randomUUID();
let nodes=[],assets=new Map(),history=[],busy=false,boxes=[],renderer;
const selected=()=>nodes.find(n=>n.id===$('list').value);
const info=n=>assets.get(n.asset).material;
function tree(list){
 const children=new Map();for(const n of list){const key=n.parent??'';if(!children.has(key))children.set(key,[]);children.get(key).push(n)}
 const out=[],stack=(children.get('')||[]).map(n=>[n,0]).reverse();while(stack.length){const [n,depth]=stack.pop();out.push([n,depth]);for(const c of [...(children.get(n.id)||[])].reverse())stack.push([c,depth+1])}
 if(out.length!==list.length)throw Error('父对象不存在或循环引用');return out;
}
function patch(list,id,change){
 const root=list.find(n=>n.id===id);if(!root)throw Error('对象不存在');const updated={...root,...change};const moved=new Set([id]);
 if(change.xyz||change.scale)for(const [n] of tree(list))if(moved.has(n.parent))moved.add(n.id);
 const ratio=updated.scale/root.scale;
 return list.map(n=>n===root?updated:!moved.has(n.id)?n:{...n,scale:n.scale*ratio,xyz:n.xyz.map((v,i)=>updated.xyz[i]+(v-root.xyz[i])*ratio)});
}
function paint(n,bank,tint){const old=bank.get(n.asset);if(!old.material)throw Error('仅支持均质块着色');const material={...old.material,tint},asset=uid();bank.set(asset,{...old,material,bytes:block(material)});return {asset}}
function refresh(id){clearPlan();$('residency').textContent='';
 const index=new Map(nodes.map((n,i)=>[n.id,i+1]));
 $('list').replaceChildren(...tree(nodes).map(([n,d])=>new Option(`${'　'.repeat(Math.min(8,d))}${d?'↳ ':''}${index.get(n.id)} · ${assets.get(n.asset).name}`,n.id)));
 $('list').value=id||nodes.at(-1)?.id||'';
 $('asset').replaceChildren(...Array.from(assets,([key,a])=>new Option(a.name,key)));
 const n=selected();$('props').disabled=!n;$('undo').disabled=!history.length;
 $('fracture').hidden=!n||!info(n);
 $('mass').textContent=`均质块总质量 ${nodes.reduce((v,n)=>v+mass(n,info(n)),0).toFixed(4)} kg`;
 if(n){$('parent').replaceChildren(new Option('场景根',''),...nodes.filter(v=>v!==n).map(v=>new Option(`${index.get(v.id)} · ${assets.get(v.asset).name}`,v.id)));$('parent').value=n.parent||'';$('tint').value=info(n)?.tint||'#619fae';$('asset').value=n.asset;$('solid').checked=n.solid;[...n.xyz,n.scale].forEach((v,i)=>$('v'+i).value=v)}
 const hits=[];boxes.forEach((a,i)=>{if(nodes[i].solid)for(let j=0;j<i;j++){const b=boxes[j];if(nodes[j].solid&&a.max.every((v,k)=>v>b.min[k]+1e-6&&a.min[k]<b.max[k]-1e-6))hits.push(`${j+1} ↔ ${i+1}`)}});
 $('hits').textContent=hits.length?'包围盒相交：'+hits.join('，'):'无包围盒相交';$('stats').textContent=`${nodes.length} 个对象 · ${assets.size} 个资产`;
}
async function apply(next,bank=assets,id,mode='edit'){
 const ids=new Set();for(const n of next){if(typeof n.id!=='string'||!n.id||ids.has(n.id)||!bank.has(n.asset)||typeof n.solid!=='boolean'||!Array.isArray(n.xyz)||n.xyz.length!==3||!n.xyz.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000)||!Number.isFinite(n.scale)||n.scale<=0||n.scale>1000)throw Error('节点或变换无效');ids.add(n.id)}
 tree(next);const result=await renderer.sync(next,bank);
 if(mode==='edit'){history.push([nodes,assets,$('list').value]);if(history.length>32)history.shift()}else if(mode==='open')history=[];else history.pop();
 nodes=next;assets=bank;boxes=result;refresh(id);
}
function run(fn){return async()=>{if(busy||!renderer)return;busy=true;$('error').textContent='';document.querySelector('main').inert=true;try{await fn()}catch(e){refresh($('list').value);$('error').textContent=e.message}finally{busy=false;document.querySelector('main').inert=false}}}
function edit(change){return run(()=>{const n=selected();return apply(patch(nodes,n.id,change(n)),assets,n.id)})}
;['X','Y','Z','缩放'].forEach((label,i)=>{const l=document.createElement('label'),v=document.createElement('input');l.textContent=label;v.type='number';v.step=.1;v.id='v'+i;v.onchange=edit(n=>i===3?{scale:v.valueAsNumber}:{xyz:n.xyz.map((x,j)=>i===j?v.valueAsNumber:x)});l.append(v);$('fields').append(l)});
$('parent').onchange=edit(()=>({parent:$('parent').value}));
$('tint').onchange=run(()=>{const n=selected(),bank=new Map(assets);return apply(patch(nodes,n.id,paint(n,bank,$('tint').value)),bank,n.id)});
$('list').onchange=()=>refresh($('list').value);$('solid').onchange=edit(()=>({solid:$('solid').checked}));$('asset').onchange=edit(()=>({asset:$('asset').value}));
$('undo').onclick=run(()=>apply(...history.at(-1),'undo'));
async function ensurePhysics(){
 if(!window.matterStart){const go=new Go();const {instance}=await WebAssembly.instantiate(await (await fetch('player.wasm')).arrayBuffer(),go.importObject);go.run(instance)}
}
function physicsData(){return new TextEncoder().encode(JSON.stringify({bindings:[...assets.keys()],nodes:nodes.map((n,i)=>({...n,half:boxes[i].half}))}))}
async function settle(remove){
 await ensurePhysics();const id=selected().id,removed=remove?id:'';
 const result=matterDrop(physicsData(),removed);if(typeof result!=='string')throw Error(result.error);
 const changes=new Map(Object.entries(JSON.parse(result)));
 const next=nodes.filter(n=>n.id!==removed).map(n=>remove&&n.parent===removed?{...n,parent:selected().parent||''}:n).map(n=>changes.has(n.id)?{...n,xyz:[n.xyz[0],changes.get(n.id),n.xyz[2]]}:n);
 await apply(next,assets,remove?undefined:id);$('residency').textContent=`支撑结算 · ${changes.size} 个对象移动 · 地面 Y = −1`;
}
$('remove').onclick=run(()=>settle(true));$('settle').onclick=run(()=>settle(false));
$('copy').onclick=run(()=>{const n=selected();return apply([...nodes,{...n,id:uid(),xyz:n.xyz.map((x,i)=>i?x:x+.5)}])});
$('add').onclick=()=>$('file').click();$('read').onclick=()=>$('project').click();
$('file').onchange=run(async()=>{const f=$('file').files[0];$('file').value='';if(!f)return;if(f.size>128*1024**2)throw Error('资产超过 128 MiB');const bytes=await f.arrayBuffer(),asset=uid();inspectGLB(bytes);return apply([...nodes,{id:uid(),asset,xyz:[nodes.length*1.6-.8,0,0],scale:.7,solid:true}],new Map(assets).set(asset,{name:f.name,bytes,material:material(bytes)}))});
function makeBlock(bank,m,xyz,scale){const asset=uid();bank.set(asset,{name:m.faces?'碎块':'均质块',material:m,bytes:block(m)});return {id:uid(),asset,xyz,scale,solid:true}}
$('block').onclick=run(()=>{const density=$('density').valueAsNumber;if(!(density>0&&density<=1e6))throw Error('密度需在 0 到 1000000 之间');const bank=new Map(assets);return apply([...nodes,makeBlock(bank,{density,shape:[1,1,1],faces:0},[0,0,0],.5)],bank)});
$('split').onclick=run(async()=>{const n=selected(),bank=new Map(assets);const parts=split(n,info(n),$('axis').selectedIndex,$('force').valueAsNumber).map(p=>({...makeBlock(bank,p.material,p.xyz,p.scale),solid:n.solid,parent:n.parent}));
 const next=nodes.flatMap(v=>v===n?parts:[v.parent===n.id?{...v,parent:parts[0].id}:v]);if(!next.some(v=>v.asset===n.asset))bank.delete(n.asset);
 await apply(next,bank,parts[0].id);$('residency').textContent='橙色为断面 · 单击选择碎块';});
function encode(bytes){let s='';const a=new Uint8Array(bytes);for(let i=0;i<a.length;i+=24576)s+=btoa(String.fromCharCode(...a.subarray(i,i+24576)));return s}
function projectData(){return {version:2,player:selected()?.id,nodes:nodes.map((n,i)=>({...n,half:boxes[i].half})),assets:Array.from(assets,([id,a])=>({id,name:a.name,data:encode(a.bytes)}))};}
$('save').onclick=run(()=>{const data=projectData();const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)]));a.download='Matter.scene.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)});
$('project').onchange=run(async()=>{const f=$('project').files[0];$('project').value='';if(!f)return;const p=JSON.parse(await f.text()),bank=new Map();if(p.version!==2||!Array.isArray(p.nodes)||!Array.isArray(p.assets))throw Error('不支持的工程');for(const a of p.assets){if(typeof a.id!=='string'||!a.id||bank.has(a.id)||typeof a.name!=='string')throw Error('无效资产');const bytes=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0)).buffer;inspectGLB(bytes);bank.set(a.id,{name:a.name,bytes,material:material(bytes)})}return apply(p.nodes,bank,p.nodes.some(n=>n.id===p.player)?p.player:null,'open')});
let cameraDirty=true,stream=null;
function schedule(eye){
 if(!actor||busy||stream||!cameraDirty)return;
 cameraDirty=false;
 const {active,deferred}=residentSet(nodes,boxes,actor,eye);
 stream=renderer.sync(active,assets).then(()=>{
  $('residency').textContent=`渲染驻留 ${active.length}/${nodes.length} · 离屏休眠 ${nodes.length-active.length-deferred} · 预算等待 ${deferred} · 物理 ${nodes.length}`;
 }).catch(e=>{$('error').textContent=e.message}).finally(()=>{stream=null});
}
let actor=null,previous=0;const keys=new Set();
window.addEventListener('keydown',e=>{if(actor&&['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE'].includes(e.code)){keys.add(e.code);e.preventDefault()}});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());
$('run').onclick=run(async()=>{
 clearPlan();$('plan').hidden=!actor;if(actor){keys.clear();await stream;await renderer.sync(nodes,assets);matterStop();actor=null;$('residency').textContent='';refresh($('list').value)}else{
 const n=selected();if(!n)throw Error('先添加并选择一个对象');
 await ensurePhysics()
 const error=matterStart(physicsData());if(error)throw Error(error);
 actor={...n};cameraDirty=true;previous=performance.now();$('stats').textContent='运行中 · WASD 移动 · Q/E 升降 · 停止后复位';$('hits').textContent='自由移动';
 }
 for(const id of ['block','list','props','add','read','save','undo'])$(id).disabled=!!actor||(id==='undo'&&!history.length);
 $('run').textContent=actor?'■ 停止并复位':'▶ 运行所选';$('run').blur();
});
function tick(){const now=performance.now(),dt=Math.min(.05,(now-previous)/1000);previous=now;if(busy||!actor||!keys.size)return;
 const axis=(a,b)=>Number(keys.has('Key'+a))-Number(keys.has('Key'+b));const dir=[axis('D','A'),axis('E','Q'),axis('S','W')];const v=matterMove(actor.id,...dir.map(x=>x*dt*2/Math.max(1,Math.hypot(...dir))));actor.xyz=v.slice(0,3);renderer.position(actor);actor.xyz.forEach((x,i)=>$('v'+i).value=x.toFixed(4));$('hits').textContent=v[3]?'碰撞 · 已阻挡':'自由移动'}
let draft=null;
function clearPlan(){draft=null;$('preview').textContent='';$('commit').disabled=$('cancel').disabled=true}
$('base').oninput=()=>{$('key').value='';clearPlan()};
$('key').oninput=$('model').oninput=$('prompt').oninput=$('cancel').onclick=clearPlan;
$('planBtn').onclick=run(async()=>{
 clearPlan();const text=$('prompt').value.trim(),model=$('model').value.trim();if(!text)throw Error('请输入指令');
 if(model)$('preview').textContent='正在请求模型…';
 let commands;try{commands=validate(model?await requestModel(text,model,$('base').value.trim(),$('key').value):parse(text))}finally{$('preview').textContent=''}
 let list=nodes,current=selected()?.id;const bank=new Map(assets),lines=[];
 for(const c of commands){
 if(c.op==='box'){
 const length=Math.max(...c.size),n=makeBlock(bank,{density:500,shape:c.size.map(x=>x/length),faces:0,tint:c.color},c.at,length/2);
 list=[...list,n];current=n.id;lines.push(`创建 #${list.length} · ${c.color} · ${c.size.join(' × ')} m · 中心 ${c.at.join(', ')}`);continue}
 if(c.op==='block'){const n=makeBlock(bank,{density:500,shape:[1,1,1],faces:0,tint:c.color},[0,0,0],.5);list=[...list,n];current=n.id;lines.push(`创建 #${list.length} · ${c.color} · 500 kg`);continue}
 const n=c.target?list[c.target-1]:list.find(v=>v.id===current);if(!n)throw Error('找不到目标对象');
 const change=c.op==='move'?{xyz:n.xyz.map((v,i)=>v+c.delta[i])}:paint(n,bank,c.color);
 list=patch(list,n.id,change);lines.push(`#${list.indexOf(list.find(v=>v.id===n.id))+1} · ${change.xyz?'移至 '+change.xyz.join(', '):'颜色 '+c.color}`);
 }
 if(list.some(n=>n.xyz.some(x=>Math.abs(x)>10000)))throw Error('位置越界');
 draft={list,bank,current};$('preview').textContent=lines.join('\n');$('commit').disabled=$('cancel').disabled=false;
});
$('commit').onclick=run(()=>{if(!draft||actor)throw Error('请重新预览');return apply(draft.list,draft.bank,draft.current)});
async function boot(){renderer=await createBackend(canvas);renderer.quality({h:1080,ibl:42000,ev:0,aa:true,ao:false,bloom:false,dof:false,shadow:false});refresh();let yaw=.3,pitch=.25,r=4;
 $('fit').onclick=()=>{r=Math.min(30,Math.max(1,...boxes.map(b=>3.5*Math.hypot(...b.max.map((x,i)=>Math.max(Math.abs(x),Math.abs(b.min[i])))))));cameraDirty=true};
 canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);canvas.onpointermove=e=>{if(e.buttons===1){cameraDirty=true;yaw-=e.movementX*.009;pitch=Math.max(-1.5,Math.min(1.5,pitch+.009*e.movementY))}};canvas.onwheel=e=>{e.preventDefault();cameraDirty=true;r=Math.max(.4,Math.min(30,r*Math.exp(.001*e.deltaY)))};
 let start;
 canvas.addEventListener('pointerdown',e=>start=[e.clientX,e.clientY]);
 canvas.addEventListener('pointerup',e=>{if(actor||busy||!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>3)return;
 const b=canvas.getBoundingClientRect(),t=Math.tan(35*Math.PI/360),x=((e.clientX-b.left)/b.width*2-1)*t*16/9,y=(1-(e.clientY-b.top)/b.height*2)*t;
 const a=Math.sin(yaw),c=Math.cos(yaw),u=Math.sin(pitch),v=Math.cos(pitch),hit=pick(boxes,[r*v*a,.05+r*u,r*v*c],[x*c-y*u*a-v*a,y*v-u,-x*a-y*u*c-v*c]);
 if(hit){refresh(hit.id);const m=info(selected());$('residency').textContent=m&&(m.faces>>hit.face&1)?'已选中断面':'已选中对象'}});
 function frame(){tick();const d=r*Math.cos(pitch);const eye=[d*Math.sin(yaw),.05+r*Math.sin(pitch),d*Math.cos(yaw)];schedule(eye);renderer.draw({eye});requestAnimationFrame(frame)}frame()}
boot().catch(e=>$('error').textContent=e.message);
