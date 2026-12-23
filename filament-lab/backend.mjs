export function inspectGLB(bytes){
 const v=new DataView(bytes);if(v.byteLength<24||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==v.byteLength||v.getUint32(16,true)!==0x4e4f534a)throw Error('需要完整的 GLB 2.0 文件');
 const len=v.getUint32(12,true);if(len>v.byteLength-20)throw Error('GLB 数据不完整');
 const j=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)));
 if(!j.meshes?.length||!j.nodes?.length)throw Error('资产没有可显示的网格');
 if([...(j.buffers||[]),...(j.images||[])].some(x=>x.uri))throw Error('请将外部纹理和缓冲区嵌入 GLB 再导入');
 if(j.extensionsRequired?.length)throw Error('当前导入器尚未验证必需扩展：'+j.extensionsRequired.join(', '));
 return {cad:j.extras?.matterCAD?.version===1?j.extras.matterCAD:null,meshes:j.meshes.length,materials:j.materials?.length||0,images:j.images?.length||0,animations:j.animations?.length||0};
}
export async function createBackend(canvas){
 await new Promise(ok=>globalThis.Filament.init([],ok));
 const F=globalThis.Filament,engine=F.Engine.create(canvas),gl=canvas.getContext('webgl2'),info=gl.getExtension('WEBGL_debug_renderer_info'),gpu=info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
 if(!gpu||/swiftshader|llvmpipe|software|\bwarp\b/i.test(gpu))throw Error('请启用硬件 GPU 加速');
 const scene=engine.createScene(),renderer=engine.createRenderer(),view=engine.createView(),swap=engine.createSwapChain(),entities=F.EntityManager.get(),camera=engine.createCamera(entities.create()),loader=engine.createAssetLoader(),tm=engine.getTransformManager(),rm=engine.getRenderableManager();
 view.setCamera(camera);view.setScene(scene);renderer.setClearOptions({clear:true,clearColor:[.052,.077,.095,1]});
 const ibl=engine.createIblFromKtx1(new Uint8Array(await (await fetch('./studio-ibl.ktx')).arrayBuffer()));ibl.setIntensity(42000);scene.setIndirectLight(ibl);
 let key,active;
 for(const [color,direction,intensity] of [[[1,.87,.70],[-.75,-1,-.54],85000],[[.55,.72,1],[.55,-.3,.8],37000]]){
 const light=entities.create();F.LightManager.Builder(F.LightManager$Type.DIRECTIONAL).color(color).direction(direction).intensity(intensity*.55).build(engine,light);scene.addEntity(light);key??=light;}
 function dispose(m){if(!m)return;scene.removeEntities(m.parts);for(const e of m.parts)e.delete();m.root.delete();loader.destroyAsset(m.asset);}
 async function prepare(bytes){const meta=inspectGLB(bytes),asset=loader.createAsset(new Uint8Array(bytes));if(!asset)throw Error('Filament 无法读取此模型');
 const next={asset,parts:[],root:tm.getInstance(asset.getRoot())};try{
 await new Promise(ok=>asset.loadResources(ok));
 const box=asset.getBoundingBox();if(![...box.min,...box.max].every(Number.isFinite)||!box.max.some((v,i)=>v>box.min[i]))throw Error('模型边界无效');
 next.base=F.fitIntoUnitCube(box,0);next.box=box;tm.setTransform(next.root,next.base);next.animator=asset.getInstance().getAnimator();
 while(true){const e=asset.popRenderable();if(!e.getId()){e.delete();break;}next.parts.push(e);const inst=rm.getInstance(e);rm.setReceiveShadows(inst,true);rm.setCastShadows(inst,true);inst.delete();}
 if(!next.parts.length)throw Error('没有就绪的渲染部件');
 const anim=next.animator;meta.clips=Array.from({length:anim.getAnimationCount()},(_,i)=>({name:anim.getAnimationName(i)||`动作 ${i+1}`,duration:anim.getAnimationDuration(i)}));
 if(meta.clips.length!==meta.animations)throw Error('部分动画无法解析');
 }catch(e){dispose(next);throw e}
 next.meta=meta;return next;}
 async function load(bytes){const next=await prepare(bytes),meta=next.meta;dispose(active);active=next;for(const part of active.parts)scene.addEntity(part);return meta;}
 function quality(q){canvas.width=q.h*16/9;canvas.height=q.h;view.setViewport([0,0,canvas.width,canvas.height]);camera.setProjectionFov(35,16/9,.1,40,F.Camera$Fov.VERTICAL);camera.setExposure(16,1/125,100*2**q.ev);ibl.setIntensity(q.ibl);view.setAntiAliasing(q.aa?F.View$AntiAliasing.FXAA:F.View$AntiAliasing.NONE);view.setAmbientOcclusionOptions({enabled:q.ao});view.setBloomOptions({enabled:q.bloom});view.setDepthOfFieldOptions({enabled:q.dof});const manager=engine.getLightManager(),inst=manager.getInstance(key);manager.setShadowCaster(inst,q.shadow);inst.delete();}
 function draw({eye,clip,time}){camera.lookAt(eye,[0,.05,0],[0,1,0]);camera.setFocusDistance(Math.hypot(...eye));if(active&&clip>=0){active.animator.applyAnimation(clip,time);active.animator.updateBoneMatrices();}renderer.render(swap,view)}
 const objects=new Map();
 async function sync(nodes,assets){
  const wanted=new Set(nodes.map(n=>n.id)),pending=new Map();
  try{for(const n of nodes)if(objects.get(n.id)?.binding!==assets.get(n.asset)){
   const m=await prepare(assets.get(n.asset).bytes);m.binding=assets.get(n.asset);pending.set(n.id,m);
  }}catch(e){for(const m of pending.values())dispose(m);throw e}
  for(const [id,m] of objects)if(!wanted.has(id)||pending.has(id)){dispose(m);objects.delete(id)}
  for(const [id,m] of pending){objects.set(id,m);for(const e of m.parts)scene.addEntity(e)}
  return nodes.map(n=>{
   const {m,a}=position(n);
   return {id:n.id,half:n.xyz.map((_,i)=>(m.box.max[i]-m.box.min[i])*Math.abs(m.base[i*5])/2),min:n.xyz.map((_,i)=>m.box.min[i]*a[i*5]+a[i+12]),max:n.xyz.map((_,i)=>m.box.max[i]*a[i*5]+a[i+12])};
  });
 }
 function position(n){
   const m=objects.get(n.id);
   if(m.lastScale===n.scale&&n.xyz.every((x,i)=>x===m.lastXYZ[i]))return {m,a:m.matrix};
   const a=Float32Array.from(m.base);
   for(let i=0;i<15;i++)a[i]*=n.scale;
   n.xyz.forEach((x,i)=>a[12+i]+=x);tm.setTransform(m.root,a);m.lastXYZ=n.xyz.slice();m.lastScale=n.scale;m.matrix=a;
return {m,a}}
 return {load,quality,draw,gpu,sync,position};
}
