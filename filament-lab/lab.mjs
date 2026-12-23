import {initMatter} from '../web/matter.mjs';
const $=x=>document.getElementById(x);
const canvas=$('view'),query=new URLSearchParams(location.search),walk=query.get('asset')==='walk',bench=walk||query.get('asset')==='lantern';
const resolution=query.get('res')==='720'?[1280,720]:[1920,1080];
if(bench){document.querySelector('h1').textContent='Filament · PBR 画质基准';$('assetSwitch').href='./';$('assetSwitch').textContent='← 骨骼动画与 Matter';for(const id of ['mode','kick','reset','clip','play','seek','foxCredits'])$(id).hidden=true;$('lanternCredits').hidden=false;const a=document.createElement('a');a.href=`?asset=${walk?'walk':'lantern'}&res=${resolution[1]===720?'1080':'720'}`;a.textContent=resolution[1]===720?'切换至 1080p':'切换至 720p';document.querySelector('nav').append(a);canvas.style.aspectRatio='16 / 9';canvas.style.height='auto';}
if(bench){const nav=document.querySelector('nav');const a=document.createElement('a');a.href=`?asset=${walk?'lantern':'walk'}&res=${resolution[1]}`;a.textContent=walk?'固定镜头对照':'进入庭院实走 →';nav.append(a);if(walk){document.querySelector('h1').textContent='Filament · 庭院实走';document.querySelector('header > small').textContent='WASD 移动 · 鼠标或方向键观察';canvas.style.cursor='crosshair';}}
const get=async url=>{const r=await fetch(url);if(!r.ok)throw Error(`${url}: HTTP ${r.status}`);return r;};
async function run(){
 const [sdk,recipe,fox,,environment]=await Promise.all([bench?null:initMatter(),bench?null:get('../motion.json').then(r=>r.json()),get(bench?'./Lantern.glb':'./Fox.glb').then(r=>r.arrayBuffer()),new Promise(resolve=>globalThis.Filament.init([],resolve)),bench?get('./studio-ibl.ktx').then(r=>r.arrayBuffer()):null]);
 const F=globalThis.Filament;
 const engine=F.Engine.create(canvas),gl=canvas.getContext('webgl2');
 const info=gl?.getExtension('WEBGL_debug_renderer_info');const gpu=info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
 if(!gpu||/swiftshader|llvmpipe|software|\bwarp\b/i.test(gpu))throw Error('需要 WebGL2 硬件显卡');
 canvas.dataset.gpu=gpu;
 const scene=engine.createScene(),renderer=engine.createRenderer(),view=engine.createView(),swap=engine.createSwapChain(),entities=F.EntityManager.get(),camera=engine.createCamera(entities.create());
 view.setCamera(camera);view.setScene(scene);renderer.setClearOptions({clear:true,clearColor:[.052,.077,.095,1]});
 if(bench){const ibl=engine.createIblFromKtx1(new Uint8Array(environment));ibl.setIntensity(42000);scene.setIndirectLight(ibl);}
 camera.lookAt(bench?[1.65,.92,2.60]:[2.8,1.65,3.7],[0,.05,0],[0,1,0]);
 let keyLight;
 for(const [color,direction,intensity] of [[[1,.87,.70],[-.75,-1,-.54],85000],[[.55,.72,1],[.55,-.3,.8],37000]]){
  const light=entities.create();F.LightManager.Builder(F.LightManager$Type.DIRECTIONAL).color(color).direction(direction).intensity(bench?intensity*.55:intensity).castShadows(walk&&!keyLight).build(engine,light);scene.addEntity(light);keyLight??=light;
 }
 const loader=engine.createAssetLoader(),asset=loader.createAsset(new Uint8Array(fox));
 if(!asset)throw Error('Filament 无法解析此 GLB');
 const tm=engine.getTransformManager(),root=tm.getInstance(asset.getRoot()),base=F.fitIntoUnitCube(asset.getBoundingBox(),0);
 await new Promise(resolve=>asset.loadResources(resolve));
 const rm=engine.getRenderableManager();let ground,px=2.6,pz=3.8,yaw=Math.atan2(-px,-pz),pitch=-.065,moveLamp,shadow=true;const keys=new Set();
 if(walk){
  ground=loader.createAsset(new Uint8Array(await get('./Courtyard.glb').then(x=>x.arrayBuffer())));await new Promise(resolve=>ground.loadResources(resolve));
  const nav=document.querySelector('nav'),make=(text,fn)=>{const b=document.createElement('button');b.textContent=text;b.onclick=fn;nav.append(b);return b;};
  moveLamp=make('切换光向',()=>{const manager=engine.getLightManager(),inst=manager.getInstance(keyLight);manager.setDirection(inst,[moveLamp.dataset.flip==='1'?-.75:.75,-1,-.54]);inst.delete();moveLamp.dataset.flip=moveLamp.dataset.flip==='1'?'0':'1';});
  make('阴影：开',e=>{shadow=!shadow;const manager=engine.getLightManager(),inst=manager.getInstance(keyLight);manager.setShadowCaster(inst,shadow);inst.delete();e.target.textContent=shadow?'阴影：开':'阴影：关';});
  window.addEventListener('keydown',e=>{if(/^(Key[WASD]|Arrow(Left|Right|Up|Down))$/.test(e.code)){keys.add(e.code);e.preventDefault();}});
  window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());
  canvas.onclick=()=>canvas.requestPointerLock?.()?.catch?.(()=>{});
  document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){yaw-=e.movementX*.0023;pitch=Math.max(-1.3,Math.min(1.3,pitch-e.movementY*.0023));}});
 }

 const animator=asset.getInstance().getAnimator();
 for(let i=0;i<animator.getAnimationCount();i++)$('clip').append(new Option(animator.getAnimationName(i),i));
 let session,pose,origin,driven=false,advancing=false,playing=true,seconds=0,last=0,carry=0,updates=0,packet=0,inScene=0,dx=0,dy=0,dz=0,spin=0,needsPose=true;
 const body=29;
 function reset(){session?.close();session=sdk.create(recipe);session.motionFrame();pose=null;origin=null;advancing=false;carry=0;dx=dy=dz=spin=0;needsPose=true;packet=0;}
 if(!bench)reset();
 $('mode').onclick=()=>{driven=!driven;$('mode').setAttribute('aria-pressed',String(driven));$('mode').textContent=`Matter 驱动：${driven?'开':'关'}`;$('kick').disabled=!driven;needsPose=true;};
 $('kick').onclick=()=>{reset();const reply=session.request({动作:'施力',位置:[0,0],邻格:[1,0],载荷:240});if(reply.错误){$('stats').textContent=reply.错误;return;}advancing=true;};
 $('reset').onclick=reset;
 $('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'暂停':'播放';};
 $('clip').onchange=()=>seconds=0;
 $('seek').oninput=()=>{seconds=Number($('seek').value)/1000*animator.getAnimationDuration(Number($('clip').value));if(playing)$('play').click();};
 function step(){let f=session.motionFrame(true);if(!f){session.request({动作:'推进',时长:1});f=session.motionFrame();}packet=f.byteLength;pose=f.byId.get(body);if(!pose)return;
 origin??=[...pose.原重心];const [x,y,z]=pose.重心;
 const next=[(x-origin[0])*.12,(y-origin[1])*.12,(z-origin[2])*.12,pose.转角];
 if(next.some((v,i)=>v!==[dx,dy,dz,spin][i])){[dx,dy,dz,spin]=next;needsPose=true;}
 if(pose.休眠)advancing=false;
 }
 let count=0,total=0,mean=0,samples=[],summary=null;
 function frame(now){const interval=now-(last||now),dt=Math.min(.1,interval/1000);last=now;
 if(bench&&inScene&&interval>0){samples.push(interval);if(samples.length===180){const ordered=[...samples].sort((a,b)=>a-b);summary={mean:samples.reduce((a,b)=>a+b,0)/180,p95:ordered[170],n:180};samples=[]}}if(dt){count++;total+=dt;if(count===30){mean=total/count*1000;total=count=0;}}
 if(advancing){carry+=dt;while(carry>=1/60&&advancing){carry-=1/60;step();}}
 const clip=Number($('clip').value),duration=animator.getAnimationCount()?animator.getAnimationDuration(clip):0;if(playing&&duration)seconds=(seconds+dt)%duration;
 if(duration){animator.applyAnimation(clip,seconds);animator.updateBoneMatrices();if(playing)$('seek').value=seconds/duration*1000;}
 if(needsPose){const [a,b,c,r]=driven?[dx,dy,dz,spin]:[0,0,0,0],s=Math.sin(r),k=Math.cos(r);if(walk){const box=asset.getBoundingBox(),scale=2.75/(box.max[1]-box.min[1]);tm.setTransform(root,[scale,0,0,0,0,scale,0,0,0,0,scale,0,-(box.min[0]+box.max[0])*scale/2,-box.min[1]*scale,-(box.min[2]+box.max[2])*scale/2,1]);}else tm.setTransform(root,F.multiplyMatrices([k,0,-s,0,0,1,0,0,s,0,k,0,a,b,c,1],base));updates++;needsPose=false;}
 for(const [model,isGround] of [[asset,false],[ground,true]])if(model)while(true){const entity=model.popRenderable();if(!entity.getId()){entity.delete();break;}scene.addEntity(entity);if(walk){const inst=rm.getInstance(entity);rm.setReceiveShadows(inst,true);rm.setCastShadows(inst,!isGround);inst.delete();}inScene++;entity.delete();}
 if(walk){const k=code=>+keys.has(code);yaw+=(k('ArrowLeft')-k('ArrowRight'))*dt*1.5;pitch=Math.max(-1.3,Math.min(1.3,pitch+(k('ArrowUp')-k('ArrowDown'))*dt));const f=k('KeyW')-k('KeyS'),r=k('KeyD')-k('KeyA'),speed=1.8*dt/Math.max(1,Math.hypot(f,r));const x=Math.max(-5.4,Math.min(5.4,px+speed*(f*Math.sin(yaw)-r*Math.cos(yaw)))),z=Math.max(-5.4,Math.min(5.4,pz+speed*(f*Math.cos(yaw)+r*Math.sin(yaw))));if(Math.hypot(x,z)>.53){px=x;pz=z;}camera.lookAt([px,1.62,pz],[px+Math.sin(yaw)*Math.cos(pitch),1.62+Math.sin(pitch),pz+Math.cos(yaw)*Math.cos(pitch)],[0,1,0]);canvas.dataset.position=`${px.toFixed(3)},${pz.toFixed(3)}`;}

 const ratio=Math.min(devicePixelRatio,1.5),w=bench?resolution[0]:Math.max(1,Math.round(canvas.clientWidth*ratio)),h=bench?resolution[1]:Math.max(1,Math.round(canvas.clientHeight*ratio));
 if(canvas.width!==w||canvas.height!==h||!canvas.dataset.ready){canvas.width=w;canvas.height=h;view.setViewport([0,0,w,h]);camera.setProjectionFov(35,w/h,.1,40,F.Camera$Fov.VERTICAL);canvas.dataset.ready='true';}
 renderer.render(swap,view);
 if(bench){$('stats').dataset.benchmark=summary?JSON.stringify(summary):'';$('stats').textContent=`${w} × ${h} 实际渲染 · ${summary?`平均 ${summary.mean.toFixed(1)} ms · P95 ${summary.p95.toFixed(1)} ms · ${summary.n} 帧`:'采集 180 帧中…'} · ${gpu}`;}else{
 const displacement=driven?Math.hypot(dx,dy,dz):0;$('stats').dataset.delta=String(displacement);$('stats').textContent=`GLB 加载 1 次 · ${inScene} 个渲染对象 · ${animator.getAnimationCount()} 段动画 · 根姿态写入 ${updates} 次 · Matter 包 ${packet} B · 位移 ${displacement.toFixed(3)} · 帧间隔 ${mean.toFixed(1)} ms`;
 }requestAnimationFrame(frame);}
 requestAnimationFrame(frame);
}
run().catch(e=>{$('stats').textContent=e.message;console.error(e);});



