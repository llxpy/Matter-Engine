// Original compact range for Matter. Bake only the stationary environment, in VRAM.
import { BayRenderer } from './bay.mjs';
import { coastScene,coastCross } from './coast.mjs';
import { hardwareContext,linkProgram,gridVertex } from './raster.mjs';
async function watchGame(){
 const $=id=>document.getElementById(id),canvas=$('range'),g=hardwareContext(canvas),pi=Math.PI,rad=pi/180;
 const bay=new BayRenderer(g,coastScene({初始机位:6,画质:'高',车辆:3,磨损:.93,台灯:1.16}));
 const size=2048,cube=g.createTexture();g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_CUBE_MAP,cube);g.texStorage2D(g.TEXTURE_CUBE_MAP,12,g.RGB8,size,size);
 bay.eye=[12.38,1.76,13.5];bay.fov=90;bay.w=bay.h=canvas.width=canvas.height=size;bay.scheduleMirror(true);
 for(const [i,dir] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].entries()){
  $('load').textContent=`07   /   正在生成环境光照    ${i+1}  /  6`;
  await new Promise(requestAnimationFrame);
  bay.forward=dir;bay.up=dir[1]?[0,0,dir[1]]:[0,-1,0];bay.right=coastCross(dir,bay.up);
  bay.scheduleCars();bay.pass(true);bay.pass(false);
  g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_CUBE_MAP,cube);g.copyTexSubImage2D(g.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,0,0,0,0,size,size);
 }
 g.generateMipmap(g.TEXTURE_CUBE_MAP);bay.dispose();if(g.getError())throw Error('显卡环境缓存初始化失败');
 const bg=linkProgram(g,gridVertex,`#version 300 es
 precision highp float;in vec2 pos;uniform samplerCube env;uniform mat3 axes;uniform vec2 lens;uniform float flash;out vec4 frag;
 void main(){vec3 ray=axes*vec3(pos*lens,1.);vec3 c=texture(env,ray).rgb;
 c=clamp((c-.27)*1.06+.27,0.,1.);c*=1.-.085*dot(pos,pos);c+=flash*vec3(.43,.24,.078)*exp(-2.3*dot(pos,pos));frag=vec4(c,1.);}`);
 const material=linkProgram(g,`#version 300 es
 precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 norm;layout(location=2)in vec3 color;layout(location=3)in float finish;
 uniform vec3 origin;uniform vec2 lens;uniform mat3 spin;out vec3 N,P,C,V;flat out float k;
 void main(){P=p;N=spin*norm;V=spin*p+origin;C=color;k=finish;gl_Position=vec4(V.xy/lens,V.z*1.001-.04,V.z);}`,
 `#version 300 es
 precision highp float;in vec3 N,P,C,V;flat in float k;uniform samplerCube env;uniform mat3 axes;uniform float flash;out vec4 frag;
 float grit(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 void main(){vec3 n=normalize(N),v=normalize(-V),l=normalize(vec3(-.4,.85,-.25));float grain=grit(floor(P*1550.))-.5;float wear=grit(floor(P*vec3(550.,1300.,65.)))-.5;
 float f=pow(1.-abs(clamp(dot(n,v),-1.,1.)),3.);vec3 refl=textureLod(env,axes*reflect(-v,n),k<.1?5.:3.6).rgb;
 vec3 c=C*(.52+.56*max(0.,dot(n,l))+.16*n.y)+refl*(.08+k*.26+f*.19)+grain*.037+wear*.023;
 c+=vec3(1.,.88,.69)*pow(max(0.,dot(n,normalize(l+v))),38.)*.39*k;
 c+=flash*vec3(.8,.38,.09)*(.15+max(n.z,0.));if(k>1.5)c=C;
 if(k<1.5 && V.z<1.2){
 float scratch=smoothstep(.462,.5,wear)*smoothstep(.14,.5,grain);
 c+=scratch*.095;c*=.82+.18*smoothstep(-.06,.07,P.y);
 if(P.y>.08&&P.y<.165&&P.z>.29&&P.z<.38){float d=length(P.xy-vec2(0,.122));if(d<.036)c*=.55;}
 }frag=vec4(c,1.);}`);
 function bind(program,names){g.useProgram(program);const o={};for(const name of names.split(' '))o[name]=g.getUniformLocation(program,name);g.uniform1i(g.getUniformLocation(program,'env'),7);return o}
 const sky=bind(bg,'axes lens flash'),model=bind(material,'axes lens flash origin spin');
 let vertices=[];
 function quad(a,b,c,d,n,m,color,k){let col=[color>>16,(color>>8)&255,color&255].map(t=>t/255);for(const [v,u] of [[a,n],[b,m],[c,m],[a,n],[c,m],[d,n]])vertices.push(...v,...u,...col,k)}
 function block(x,y,z,w,h,d,col,k=.5,b=.001){
  const X=w/2,Y=h/2,Z=d/2;tube(x,y,z,0,d,col,k,8,[[X-b,Y],[X,Y-b],[X,-Y+b],[X-b,-Y],[-X+b,-Y],[-X,-Y+b],[-X,Y-b],[-X+b,Y]]);
 }
 function tube(x,y,z,r,d,col,k=.75,count=36,pts=null,hole=0){
 const pt=i=>pts?pts[i%count]:[r*Math.cos(2*pi*i/count),r*Math.sin(2*pi*i/count)];
 const point=(a,z0,scale=1)=>[x+a[0]*scale,y+a[1]*scale,z+z0*d/2];
 for(let i=0;i<count;i++){
 const a=pt(i),b=pt(i+1),n=pts?[a[1]-b[1],b[0]-a[0],0]:[...a,0],m=pts?n:[...b,0];
 quad(point(a,-1),point(b,-1),point(b,1),point(a,1),n,m,col,k);
 const s=hole?hole/r:0;
 for(const j of [-1,1])quad(point(a,j),point(b,j),point(b,j,s),point(a,j,s),[0,0,j],[0,0,j],col,k);
 if(hole)quad(point(a,-1,s),point(b,-1,s),point(b,1,s),point(a,1,s),n.map(t=>-t),m.map(t=>-t),col,k);
 }}
 function mesh(){const vao=g.createVertexArray();g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array(vertices),g.STATIC_DRAW);const count=vertices.length/10;vertices=[];for(let i=0;i<4;i++){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,i===3?1:3,g.FLOAT,false,40,i*12)}return {vao,count}}
 const steel=0x242a30,dark=0x111519,light=0x525b5e,sand=0x746049;
 // Machined receiver, vented guard, rail, sight housing, fasteners and knurled caps.
 block(0,0,.35,.079,.091,.32,steel,.7,.011);block(0,-.055,.31,.068,.077,.26,dark,.3,.009);
 block(0,.008,.61,.069,.077,.243,sand,.43,.012);tube(0,.004,.75,.021,.116,dark);tube(0,.004,.833,.029,.145,steel);
 for(let j=0;j<10;j++)tube(0,.004,.77+j*.013,.0297,.002,dark);
 block(0,.05,.454,.042,.012,.523,dark);for(let i=0;i<40;i++)block(0,.059,.212+i*.0127,.048,.008,.007,steel,.8);
 for(const side of [-1,1]){
 block(side*.0395,.008,.325,.006,.04,.188,dark);
 for(let i=0;i<8;i++)block(side*.0347,.012,.523+i*.025,.002,.018,.016,dark,.18);
 for(let i=0;i<12;i++)block(side*.0415,.002,.26+i*.012,.004,.039,.004,steel);
 block(side*.027,-.002,.184,.017,.047,.021,sand,.43,.004);tube(side*.027,.002,.17,.005,.012,dark);
 }
 block(0,.072,.348,.071,.026,.121,dark,.3,.004);block(0,.087,.348,.062,.012,.095,steel);
 for(let i=0;i<3;i++)tube(0,.122,.34+i*.02,.044,.022,i===1?dark:steel,.65,64,null,.035);
 tube(0,.122,.304,.045,.012,light,.8,64,null,.041);tube(0,.122,.298,.041,.008,dark,.3,64,null,.035);
 for(let i=0;i<40;i++){let a=2*pi*i/40;tube(.043*Math.cos(a),.122+.043*Math.sin(a),.324,.0018,.025,steel,.7,8)}
 block(.048,.122,.35,.029,.032,.03,dark,.5,.006);block(0,.168,.35,.026,.013,.025,steel);
 for(const x of [-.023,.023]){tube(x,.072,.286,.006,.005,light);tube(x,.072,.282,.003,.004,dark,.1,6)}
 block(0,.042,.198,.048,.009,.013,dark);block(0,.044,.19,.019,.002,.004,0xf4a734,2,0);
 for(let i=0;i<6;i++){
 const a=pi*i/3;let x=.038*Math.cos(a),y=.122+.038*Math.sin(a);
 tube(x,y,.292,.00225,.004,light,.9,14);tube(x,y,.289,.00155,.003,0x06090b,.1,6);
 }
 for(let i=0;i<16;i++)block(.035+i*.00165,.122,.35,.0009,.033,.032,steel,.72,.0003);
 for(let i=0;i<8;i++)block(0,.161+i*.002,.35,.03,.001,.027,dark,.55,.0003);
 for(const side of [-1,1]){
 block(side*.029,.014,.19,.013,.006,.004,steel,.85,.001);
 block(side*.026,.007,.181,.012,.002,.004,light,.6,.0004);
 tube(side*.027,-.006,.157,.006,.01,steel,.85,24);tube(side*.027,-.006,.151,.003,.003,dark,.1,6);
 block(side*.033,.024,.262,.012,.013,.09,steel,.72,.003);
 }
 block(0,.07,.28,.027,.009,.005,0x080909,.15);
 for(let i=0;i<12;i++)block((i-5.5)*.0018,.07,.277,.0008,i%3===0?.005:.003,.001,0x918d77,.2,.0001);
 const gun=mesh();
 // Suspended enamel practice plates with concentric scoring rings.
 tube(0,0,0,.184,.039,steel);tube(0,0,-.021,.174,.006,0xd5c8a2,.25);tube(0,0,-.026,.147,.005,0x9a3219,.28);tube(0,0,-.03,.132,.005,0xe8dbb9,.2);tube(0,0,-.034,.095,.004,0x202729,.4);tube(0,0,-.037,.056,.004,0xff572c,2);
 for(const x of [-.105,.105]){block(x,.27,0,.016,.32,.016,dark);block(x,2.48,0,.006,4.04,.006,steel);tube(x,.126,-.027,.009,.012,light)}
 block(0,.444,0,.32,.05,.07,steel);block(0,.446,-.037,.14,.012,.005,0xffad36,2);const plate=mesh();
 const pose=(a,e)=>{const s=Math.sin(a),c=Math.cos(a),t=Math.sin(e),u=Math.cos(e);return [c,0,s,-s*t,u,c*t,s*u,t,-c*u]};
 const identity=[1,0,0,0,1,0,0,0,1];
 let yaw=pi/2-.19,pitch=.005,ads=0,zoom=false,active=false,finished=false,elapsed=0,hits=0,ammo=10,shots=0,reload=0,kick=0,flash=0,next=0,marker=0,last=0,delay=0,angle=0,height=0,dist=0,audio;
 const targets=[[-.19,.005,3.6],[.43,.12,3.4],[-.56,-.09,3.5],[.18,-.16,2.9],[-.38,.2,3.6],[.58,-.025,3.3],[.03,.13,4.1],[-.5,.07,3.3],[.31,-.05,3.4],[-.12,-.16,3.1],[.48,.18,3.2],[0,0,3.6]];
 function target(){const [a,e,d]=targets[hits%targets.length];angle=pi/2+a+(hits>=4?.087*Math.sin(elapsed*2.2):0);height=e;dist=d}
 function hud(){$('num').textContent=String(hits).padStart(2,'0');$('ammo').textContent=reload?'换弹':String(ammo).padStart(2,'0');$('time').textContent=(Math.max(0,45-elapsed)).toFixed(1);$('tip').textContent=!ammo&&!reload?'R   /   换弹':''}
 function sound(hit){if(!audio)return;const buf=audio.createBuffer(1,Math.floor(audio.sampleRate*.26),audio.sampleRate),samples=buf.getChannelData(0);for(let i=0;i<samples.length;i++){const t=i/audio.sampleRate;samples[i]=(.44*(Math.random()*2-1)+.4*Math.sin(550*t))*Math.exp(-32*t)+(hit?.12*Math.sin(6800*t)*Math.exp(-12*t):0)}const src=audio.createBufferSource();src.buffer=buf;src.connect(audio.destination);src.start()}
 function pause(end=false){active=false;zoom=false;finished=end;document.exitPointerLock?.();$('panel').hidden=false;$('title').textContent=end?(hits===12?'训练完成':'时间到'):'已暂停';$('desc').textContent=`命中 ${hits} / 12　·　命中率 ${Math.round(100*hits/Math.max(1,shots))}%　·　${elapsed.toFixed(2)} 秒`;$('start').textContent=end?'再来一轮':'继续训练'}
 function start(){if(finished){elapsed=hits=shots=kick=reload=delay=marker=flash=next=0;ammo=10;yaw=pi/2-.19;pitch=.005;finished=false}active=true;$('panel').hidden=true;audio??=new AudioContext();audio.resume();canvas.requestPointerLock?.()?.catch(()=>{});last=performance.now();target();hud()}
 function shoot(){if(!active||reload||!ammo||next>0)return;ammo--;shots++;next=.125;flash=.065;kick=.05;const err=Math.acos(Math.min(1,Math.sin(pitch)*Math.sin(height)+Math.cos(pitch)*Math.cos(height)*Math.cos(angle-yaw)));const hit=delay<=0&&err<Math.atan(.184/(dist-.026));sound(hit);if(hit){hits++;marker=.17;delay=.19;if(hits===12)pause(true)}hud()}
 $('start').onclick=start;canvas.oncontextmenu=e=>e.preventDefault();canvas.onpointerdown=e=>{if(e.button===0)shoot();if(e.button===2)zoom=true};window.addEventListener('pointerup',e=>{if(e.button===2)zoom=false});
 document.addEventListener('mousemove',e=>{if(!active)return;const scale=.00155*(1-ads*.5);yaw+=e.movementX*scale;pitch=Math.max(-1.42,Math.min(1.42,pitch-e.movementY*scale))});
 document.onpointerlockchange=()=>{if(!document.pointerLockElement&&active)pause()};window.onblur=()=>{if(active)pause()};
 document.onkeydown=e=>{if(e.repeat)return;if(e.code==='Escape'&&active)pause();if(e.code==='KeyR'&&active&&!reload&&ammo<10)reload=1.18;if(e.code==='Enter'&&!active)start();if(e.code==='KeyF')$('perf').hidden=!$('perf').hidden};
 function resize(){canvas.width=Math.round(innerWidth*devicePixelRatio);canvas.height=Math.round(innerHeight*devicePixelRatio);g.viewport(0,0,canvas.width,canvas.height)}resize();window.onresize=resize;
 function draw(mesh,x,y,z,spin){g.bindVertexArray(mesh.vao);g.uniform3f(model.origin,x,y,z);g.uniformMatrix3fv(model.spin,false,spin);g.drawArrays(g.TRIANGLES,0,mesh.count)}
 let times=[],stamp=performance.now();last=stamp;
 function frame(t){let ms=t-last;last=t;const dt=Math.min(.1,Math.max(0,ms/1000));if(active){elapsed+=Math.max(0,ms/1000);if(elapsed>=45){elapsed=45;pause(true)}
 if(reload>0){reload=Math.max(0,reload-dt);if(!reload)ammo=10}delay=Math.max(0,delay-dt);next=Math.max(0,next-dt);target();hud()}
 ads+=((active&&zoom&&!reload?1:0)-ads)*(1-Math.exp(-dt*17));kick*=Math.exp(-dt*18);flash=Math.max(0,flash-dt);marker=Math.max(0,marker-dt);
 const axes=pose(yaw,pitch),f=Math.tan((59-ads*24)*rad/2),lens=[f*canvas.width/canvas.height,f];
 g.disable(g.DEPTH_TEST);g.useProgram(bg);g.bindVertexArray(null);g.uniformMatrix3fv(sky.axes,false,axes);g.uniform2fv(sky.lens,lens);g.uniform1f(sky.flash,flash*14);g.drawArrays(g.TRIANGLES,0,3);
 g.enable(g.DEPTH_TEST);g.clear(g.DEPTH_BUFFER_BIT);g.useProgram(material);g.uniformMatrix3fv(model.axes,false,axes);g.uniform1f(model.flash,flash*14);g.uniform2fv(model.lens,lens);
 const dir=pose(angle,height).slice(6),dot=i=>axes[i]*dir[0]+axes[i+1]*dir[1]+axes[i+2]*dir[2],x=dot(0),y=dot(3),z=dot(6);
 if(delay<=0&&hits<12)draw(plate,x*dist,y*dist,z*dist,identity);
 g.clear(g.DEPTH_BUFFER_BIT);g.uniform2fv(model.lens,[.565*canvas.width/canvas.height,.565]);const sway=(1-ads)*.0017*Math.sin(t*.002),dip=Math.sin(pi*reload/1.18),a=-.205*(1-ads),c=Math.cos(a),s=Math.sin(a);
 draw(gun,.142*(1-ads)+sway,-.122-(1-ads)*.111+kick*.37-dip*.19,.064-kick,[c,0,-s,0,1,0,s,0,c]);
 $('mark').style.opacity=marker>0?1:0;$('hint').textContent=active&&(z<=0||Math.abs(x)>z*lens[0]||Math.abs(y)>z*lens[1])?(z<=0||Math.abs(x)>z*lens[0]?(x>0?'靶位  →':'←  靶位'):(y>0?'↑  靶位':'↓  靶位')):'';
 if(ms>0&&ms<1000)times.push(ms);if(t-stamp>=500&&times.length){$('perf').textContent=`${Math.round(1000*times.length/times.reduce((a,b)=>a+b,0))} FPS   /   ${canvas.width} × ${canvas.height}`;times=[];stamp=t}
 requestAnimationFrame(frame)}
 target();hud();$('load').hidden=true;$('panel').hidden=false;requestAnimationFrame(frame)
}
export {watchGame};
