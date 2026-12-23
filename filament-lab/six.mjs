import {createBackend} from './backend.mjs';
import {sample,reconstruct,labels} from './hull.mjs';
const $=id=>document.getElementById(id),canvas=$('view');let renderer,state,result,yaw=.55,pitch=.43,r=6.1;
const grids=labels.map((name,k)=>{const l=document.createElement('label'),c=document.createElement('canvas');l.textContent=name;c.width=c.height=256;l.append(c);$('grids').append(l);c.onclick=e=>{const i=Math.floor(e.offsetX*16/c.clientWidth),j=Math.floor(e.offsetY*16/c.clientHeight);if(i>=16||j>=16)return;const next=structuredClone(state),row=next.views[k][j];next.views[k][j]=row.slice(0,i)+(row[i]==='1'?'0':'1')+row.slice(i+1);update(next)};return c});
async function update(next){document.querySelector('main').inert=true;$('error').textContent='';try{
 const a=reconstruct(next);if(a.bytes)await renderer.load(a.bytes);canvas.style.visibility=a.bytes?'visible':'hidden';state=next;result=a;$('pitch').value=next.pitch;
 const problems=[];grids.forEach((c,k)=>{const ctx=c.getContext('2d'),diff=a.missing[k].filter(Boolean).length;
 if(diff)problems.push(labels[k]+'缺 '+diff+' 格');
 a.missing[k].forEach((err,h)=>{const i=h%16,j=h>>4;ctx.fillStyle=err?'#ff914b':next.views[k][j][i]==='1'?'#8dd5c2':'#273539';ctx.fillRect(i*16,j*16,15,15)})});
 $('stats').textContent=`候选外壳 · ${a.count} 个占用格 · ${(a.count*next.pitch**3/1000).toFixed(3)} cm³`;
 $('note').textContent=problems.length?'投影冲突：'+problems.join('，'):a.count?'6 / 6 轮廓一致':'没有实体';$('export').disabled=!!problems.length||!a.count;
 }catch(e){$('error').textContent=e.message;if(state)$('pitch').value=state.pitch}finally{document.querySelector('main').inert=false}}
function save(data,name){const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([data]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
$('save').onclick=()=>save(JSON.stringify(state,null,2),'views.json');$('export').onclick=()=>save(result.bytes,'hull.glb');$('example').onclick=()=>update(sample());$('pitch').onchange=e=>update({...state,pitch:e.target.valueAsNumber});$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>65536)throw Error();await update(JSON.parse(await f.text()))}catch{$('error').textContent='轮廓文件无效或超过 64 KiB'}};
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);canvas.onpointermove=e=>{if(e.buttons===1){yaw-=e.movementX*.01;pitch=Math.max(-1.55,Math.min(1.55,pitch+e.movementY*.01))}};canvas.onwheel=e=>{e.preventDefault();r=Math.max(1,Math.min(15,r*Math.exp(.001*e.deltaY)))};
async function main(){document.querySelector('main').inert=true;renderer=await createBackend(canvas);renderer.quality({h:1080,ibl:48000,ev:0,aa:true,ao:true,bloom:false,dof:false,shadow:true});await update(sample());function frame(){const d=r*Math.cos(pitch);renderer.draw({eye:[d*Math.sin(yaw),.05+r*Math.sin(pitch),d*Math.cos(yaw)]});requestAnimationFrame(frame)}frame()}
main().catch(e=>$('error').textContent=e.message);
