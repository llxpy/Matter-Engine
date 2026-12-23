import {profile} from './dxf.mjs';
import {compile,mesh} from './mvk.mjs';
import {createBackend} from './backend.mjs';
const $=id=>document.getElementById(id),canvas=$('view'),src=$('source');
let renderer,current,bytes,yaw,pitch,r,loading=false;
$('reset').onclick=()=>{yaw=.5;pitch=.69;r=4.1};$('reset').click();
function dirty(){const stale=current?.source!==src.value;$('save').disabled=$('export').disabled=loading||stale;$('metrics').style.opacity=stale?.45:1}
src.oninput=()=>{dirty();$('error').textContent='修改后请重新计算'};
async function build(){if(loading||!renderer)return;loading=true;dirty();$('sample').disabled=$('importDXF').disabled=src.disabled=$('open').disabled=$('build').disabled=true;
 try{const next=compile(src.value),buffer=mesh(next);await renderer.load(buffer);current=next;bytes=buffer;
 $('metrics').innerText=`外径 ${2*next.radius} · 孔径 ${2*next.bore} · 高 ${next.height} mm\n体积 ${(next.volume/1000).toFixed(3)} cm³\n质量 ${next.kg.toFixed(4)} kg`;$('error').textContent='';}
 catch(e){$('error').textContent=e.message+'，保留上次模型'}finally{loading=false;$('sample').disabled=$('importDXF').disabled=src.disabled=$('open').disabled=$('build').disabled=false;dirty()}}
$('build').onclick=build;src.onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();build()}};
function save(data,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
$('save').onclick=()=>save(current.source,'part.mvk');$('export').onclick=()=>save(bytes,'part.glb');$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>16384){$('error').textContent='文件过大';return}src.value=await f.text();await build()};
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);canvas.onpointermove=e=>{if(e.buttons===1){yaw-=e.movementX*.01;pitch=Math.max(-1.54,Math.min(1.54,pitch+e.movementY*.01))}};canvas.onwheel=e=>{e.preventDefault();r=Math.max(.4,Math.min(15,r*Math.exp(.001*e.deltaY)))};
async function main(){dirty();renderer=await createBackend(canvas);renderer.quality({h:1080,ibl:52000,ev:0,aa:true,ao:true,bloom:false,dof:false,shadow:true});await build();function frame(){const d=r*Math.cos(pitch);renderer.draw({eye:[d*Math.sin(yaw),.05+r*Math.sin(pitch),d*Math.cos(yaw)]});requestAnimationFrame(frame)}frame()}
main().catch(e=>$('error').textContent=e.message);

async function readProfile(file){if(!file||loading)return;
 try{if(file.size>4*1024*1024)throw Error('DXF 文件上限 4 MiB');const source=profile(await file.text(),$('rho').valueAsNumber);compile(source);src.value=source;await build();if(current?.source===source)$('origin').textContent=' · '+file.name}
 catch(e){$('error').textContent=e.message+'，未替换当前定义'}}
$('importDXF').onclick=()=>$('dxf').click();$('dxf').onchange=e=>{const f=e.target.files[0];e.target.value='';readProfile(f)};
$('sample').onclick=async()=>{const r=await fetch('Spool.dxf');await readProfile(new File([await r.blob()],'Spool.dxf'))};
