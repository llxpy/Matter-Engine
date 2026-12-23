import {createBackend} from './backend.mjs';
import {residentSet} from './residency.mjs';
const status=document.getElementById('status');
async function play(){
 const renderer=await createBackend(document.getElementById('view'));
 renderer.quality({h:1080,ibl:42000,ev:0,aa:true,ao:true,bloom:false,dof:false,shadow:true});
 const {nodes,assets,player}=await (await fetch('level.json')).json();
 const bank=new Map(assets.map(a=>[a.id,{bytes:Uint8Array.from(atob(a.data),c=>c.charCodeAt(0)).buffer}]));
 const go=new Go(),{instance}=await WebAssembly.instantiate(await (await fetch('player.wasm')).arrayBuffer(),go.importObject);go.run(instance);
 const message=matterStart(new TextEncoder().encode(JSON.stringify({bindings:[...bank.keys()],nodes})));if(message)throw Error(message);
 const actor=nodes.find(n=>n.id===player)??nodes.at(-1),keys=new Set(),canvas=document.getElementById('view');
 let yaw=.42,pitch=.52,distance=nodes.reduce((r,n)=>Math.max(r,...n.xyz.map((x,i)=>(Math.abs(x)+n.half[i]*n.scale)*3.25)),4.3);
 distance=Math.min(30,distance);
 const camera=()=>[Math.sin(yaw)*distance*Math.cos(pitch),.05+distance*Math.sin(pitch),Math.cos(yaw)*distance*Math.cos(pitch)];
 let dirty=false,loading=false;
 async function update(){loading=true;dirty=false;try{await renderer.sync(residentSet(nodes,nodes,actor,camera()).active,bank)}finally{loading=false}}
 await update();
 canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
 canvas.onpointermove=e=>{if(e.buttons===1){yaw-=e.movementX*.008;pitch=Math.max(-1.5,Math.min(1.5,pitch+e.movementY*.008));dirty=true}};
 canvas.onwheel=e=>{e.preventDefault();distance=Math.min(30,Math.max(.5,distance*Math.exp(e.deltaY*.001)));dirty=true};
 window.onkeydown=e=>keys.add(e.code);window.onkeyup=e=>keys.delete(e.code);window.onblur=()=>keys.clear();
 let blocked=false;
 window.addEventListener("keydown",e=>{if(e.code==="KeyR"&&!e.repeat){location.reload()}});
 let last=performance.now();function frame(now){const dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
 const axis=(a,b)=>Number(keys.has('Key'+a))-Number(keys.has('Key'+b));const dir=[axis('D','A'),axis('E','Q'),axis('S','W')];
 if(keys.size){const v=matterMove(actor.id,...dir.map(x=>x*dt*2/Math.max(1,Math.hypot(...dir))));blocked=v[3];actor.xyz=v.slice(0,3);renderer.position(actor)}
 status.textContent=`WASD 移动 · Q/E 升降 · 拖动旋转 · 滚轮缩放 · R 重置　${blocked&&keys.size?"已阻挡":""} |　${actor.xyz.map(v=>v.toFixed(2)).join('  /  ')}`;if(dirty&&!loading)update().catch(e=>{console.error(e)});renderer.draw({eye:camera()});requestAnimationFrame(frame)}requestAnimationFrame(frame)
}
play().catch(e=>status.textContent=e.message);
