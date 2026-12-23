import {hardwareContext,linkProgram} from './raster.mjs';
const real=!!document.body.dataset.look, ray=document.body.dataset.look==='ray';
const $=id=>document.getElementById(id),canvas=$('view'),g=hardwareContext(canvas);
const prog=linkProgram(g,`#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 c;
uniform vec3 eye;uniform vec2 turn;uniform vec2 lens;uniform vec3 lamp;uniform vec3 shift;
out vec3 P,N,C;void main(){P=p+shift;N=n;C=c;vec3 q=P-eye;float cs=cos(turn.x),sn=sin(turn.x),a=dot(q.xz,vec2(sn,cs));float x=dot(q.xz,vec2(cs,-sn)),y=q.y*cos(turn.y)-a*sin(turn.y),z=a*cos(turn.y)+q.y*sin(turn.y);gl_Position=vec4(x*lens.x,y*lens.y,1.002*z-.12,z);}`,`#version 300 es
precision highp float;in vec3 P,N,C;uniform vec3 eye;uniform vec3 lamp;uniform float power;out vec4 outColor;
${real?`uniform bool rayOn;
uniform vec3 boundsLo[12],boundsHi[12];
float visibility(vec3 p,vec3 normal,vec3 light){
 if(!rayOn)return 1.;
 vec3 origin=p+normal*.015,d=light-origin;
 vec3 inv=mix(vec3(-1.),vec3(1.),greaterThanEqual(d,vec3(0.)))/max(abs(d),vec3(.00001));
 for(int i=0;i<12;i++){
  vec3 a=(boundsLo[i]-origin)*inv,b=(boundsHi[i]-origin)*inv;
  vec3 lo=min(a,b),hi=max(a,b);
  float enter=max(max(lo.x,lo.y),lo.z),leave=min(min(hi.x,hi.y),hi.z);
  if(max(enter,.0001)<min(leave,.999))return 0.;
 }
 return 1.;
}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float contact(vec2 p,vec2 center,vec2 size){vec2 q=max(abs(p-center)-size,0.);return smoothstep(0.,.85,length(q));}
void main(){
 vec3 n=normalize(N),view=normalize(eye-P);vec3 an=abs(n);
 vec2 uv=an.y>.68?P.xz:an.x>an.z?P.zy:P.xy;
 float coarse=noise(uv*1.65),fine=noise(uv*59.),pits=smoothstep(.66,.91,noise(uv*27.));
 float gray=max(C.r,max(C.g,C.b))-min(C.r,min(C.g,C.b));
 float concrete=1.-smoothstep(.046,.118,gray);float steel=smoothstep(.015,.14,C.g-C.r);
 float drip=smoothstep(.61,.87,noise(uv*vec2(5.5,.87)))*(.7+.3*coarse);
 float chips=smoothstep(.66,.86,noise(uv*13.)*.7+fine*.3)*steel;
 vec3 mat=C*(.75+.33*coarse+.16*fine-.15*pits)*(1.-.35*drip*(1.-an.y));
 mat=mix(mat,vec3(.25,.165,.09)*(0.82+.35*fine),chips*.73);
 if(P.y<.027&&n.y>.7){float oil=smoothstep(.49,.72,noise(P.xz*.48)*.77+noise(P.xz*1.9)*.23);mat=mix(mat,mat*vec3(.37,.39,.32),oil*.66);}
 float ao=1.;if(P.y<.04&&n.y>.7){float shadow=min(contact(P.xz,vec2(4,1),vec2(1,1.11)),contact(P.xz,vec2(7,1),vec2(1,1.11)));shadow=min(shadow,contact(P.xz,vec2(-5,-.5),vec2(.96,8.)));ao=mix(.43,1.,shadow);}
 vec3 light=vec3(.19,.21,.22)*ao;vec3 spec=vec3(0.);
 for(int i=0;i<3;i++){vec3 source=vec3(float(i-1)*6.,5.22,5.-float(i)*5.);vec3 l=source-P;float d2=dot(l,l);l=normalize(l);vec3 hue=i==1?vec3(.54,.72,.80):vec3(1.,.80,.56);float k=18./(5.+d2);if(dot(n,l)>0.)k*=visibility(P,n,source);light+=hue*max(dot(n,l),0.)*k*ao;spec+=hue*pow(max(0.,dot(n,normalize(l+view))),mix(42.,13.,concrete))*k*mix(.1,.028,concrete);}
 float dist=distance(P,eye);float beam=smoothstep(.88,.984,dot(-view,lamp));light+=vec3(.81,.9,1.)*max(0.,dot(n,view))*beam*power*(beam>.001?visibility(P,n,eye):1.)*12./(7.+dist*dist);
 vec3 col=mat*light+spec;if(P.y>5.26&&P.y<5.34&&min(C.r,min(C.g,C.b))>.57)col+=vec3(.53,.50,.38);
 col=mix(col,vec3(.065,.080,.079),1.-exp(-dist*.013));outColor=vec4(pow(clamp(col,0.,1.),vec3(.56)),1.);
}`:`void main(){vec3 n=normalize(N);vec3 l=vec3(-9,7,9)-P;float d=length(l),b=max(dot(n,normalize(l)),0.);float v=.29+.19*max(n.y,0.)+.10*max(n.z,0.);vec3 col=C*(v+vec3(1.35,.85,.49)*b*18./(18.+d*d));vec3 f=P-eye;float dist=length(f);float beam=pow(max(0.,dot(normalize(f),lamp)),38.);col+=C*vec3(.86,.94,1.)*max(0.,dot(n,-normalize(f)))*beam*power*19./(9.+dist*dist);float grain=fract(sin(dot(floor(P*31.),vec3(34.4,19.3,56.8)))*43758.);col*=.89+.22*grain;col=mix(col,vec3(.085,.106,.107),1.-exp(-dist*.025));outColor=vec4(pow(col,vec3(.79)),1.);}`}`);
let data=[],solid=[],seed=72;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const concrete=[.40,.43,.40],steel=[.23,.36,.35],dark=[.13,.17,.18],gold=[.82,.55,.18],rust=[.47,.26,.13],wood=[.47,.37,.22],white=[.73,.77,.68],red=[.60,.17,.11];
function face(pts,n,c){let v=rand(),r=real?.97+v*.06:.83+v*.28;for(let i=1;i<pts.length-1;i++)for(const p of [pts[0],pts[i],pts[i+1]])data.push(...p,...n,...c.map(v=>v*r))}
function box(x,y,z,w,h,d,c,block=false){const a=x-w/2,b=x+w/2,e=y-h/2,f=y+h/2,i=z-d/2,j=z+d/2;
face([[a,e,i],[b,e,i],[b,f,i],[a,f,i]],[0,0,-1],c);face([[a,e,j],[b,e,j],[b,f,j],[a,f,j]],[0,0,1],c);face([[a,e,i],[a,e,j],[a,f,j],[a,f,i]],[-1,0,0],c);face([[b,e,i],[b,e,j],[b,f,j],[b,f,i]],[1,0,0],c);face([[a,f,i],[b,f,i],[b,f,j],[a,f,j]],[0,1,0],c);face([[a,e,i],[b,e,i],[b,e,j],[a,e,j]],[0,-1,0],c);if(block)solid.push([a,b,i,j])}
// Six main planes, twelve chamfer strips and eight corner triangles.
function chamfer(x,y,z,w,h,d,r,c){
 const center=[x,y,z],half=[w/2,h/2,d/2];
 const F=(pts,n)=>face(pts.map(p=>p.map((v,i)=>v+center[i])),n,c);
 const point=(i,j,k,a,b,t)=>{const p=[0,0,0];p[i]=a;p[j]=b;p[k]=t;return p};
 for(let i=0;i<3;i++){const j=(i+1)%3,k=(i+2)%3;
  for(const a of [-1,1])F([[-1,-1],[1,-1],[1,1],[-1,1]].map(([b,t])=>point(i,j,k,a*half[i],b*(half[j]-r),t*(half[k]-r))),point(i,j,k,a,0,0));
  for(const a of [-1,1])for(const b of [-1,1]){const A=t=>point(i,j,k,a*half[i],b*(half[j]-r),t*(half[k]-r)),B=t=>point(i,j,k,a*(half[i]-r),b*half[j],t*(half[k]-r));F([A(-1),A(1),B(1),B(-1)],point(i,j,k,a,b,0))}}
 for(const a of [-1,1])for(const b of [-1,1])for(const t of [-1,1]){const sign=[a,b,t];F(sign.map((_,i)=>half.map((v,j)=>sign[j]*(v-(i===j?0:r)))),sign)}
}
function tube(x,y,z,r,h,c,axis=1,n=12){let coord=(u,v,t)=>axis===1?[x+u,y+t,z+v]:axis===2?[x+u,y+v,z+t]:[x+t,y+u,z+v];let cap=[[],[]];for(let i=0;i<n;i++){let a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n,ax=r*Math.cos(a),ay=r*Math.sin(a),bx=r*Math.cos(b),by=r*Math.sin(b);face([coord(ax,ay,-h/2),coord(bx,by,-h/2),coord(bx,by,h/2),coord(ax,ay,h/2)],axis===1?[Math.cos((a+b)/2),0,Math.sin((a+b)/2)]:axis===2?[Math.cos((a+b)/2),Math.sin((a+b)/2),0]:[0,Math.cos((a+b)/2),Math.sin((a+b)/2)],c);cap[0].push(coord(ax,ay,-h/2));cap[1].push(coord(ax,ay,h/2))}face(cap[0],axis===1?[0,-1,0]:[-1,0,0],c);face(cap[1],axis===1?[0,1,0]:[1,0,0],c)}
for(let x=-11;x<12;x+=2)for(let z=-11;z<12;z+=2){box(x,-.1,z,1.995,.2,1.995,concrete);if(rand()<.55)box(x+rand()-.5,.002,z+rand()-.5,.17+rand()*.4,.004,.025,dark)}
for(const side of [-1,1]){box(side*12,3.65,0,.3,7.3,24,concrete);box(side*12,1,0,.32,2,24,steel);if(side===1){box(-2.58,3.65,-12,18.84,7.3,.3,concrete);box(10.58,3.65,-12,2.84,7.3,.3,concrete);box(8,5.2,-12,2.32,4.2,.3,concrete);box(0,1,12,24,2,.3,steel)}for(let z=-11;z<=11;z+=1)box(side*11.8,5.6,z,.07,2,.04,dark)}
box(0,6.9,0,24,.18,24,dark);
for(let z=-10;z<=10;z+=5){for(const x of [-10,10]){box(x,3.4,z,.48,6.8,.45,steel,true);box(x,.24,z,.70,.48,.66,dark);box(x,3,z,.49,.27,.46,gold)}box(0,6.2,z,22,.24,.26,steel);box(0,5.65,z,22,.16,.12,rust);for(let x=-9;x<=9;x+=2){box(x,5.96,z,.055,.55,.08,steel)}for(const x of [-6,0,6]){box(x,5.38,z,1.7,.12,.34,dark);box(x,5.30,z,1.55,.03,.18,white)}}
for(const x of [-9,9])for(let z=-10;z<=9;z+=1.1){for(const y of [.014,.018])box(x,y,z,.07,.006,.66,gold)}
for(let z=-8;z<7;z+=1.5){box(-5,.82,z,2,.18,1.47,steel,true);for(const x of [-5.86,-4.14])box(x,.48,z,.10,.9,.1,dark);for(let i=0;i<6;i++)tube(-5,.98,z-.59+i*.235,.105,1.73,steel,0,8)}
for(const x of [4,7]){box(x,.54,1,2.05,1.08,2.25,dark,true);if(real)chamfer(x,1.72,1,1.99,1.27,1.96,.065,steel);else box(x,1.72,1,1.99,1.27,1.96,steel);box(x,1.74,-.01,1.57,.98,.10,dark);for(let i=0;i<8;i++)box(x,1.34+i*.077,-.082,1.12,.027,.06,steel);box(x+.68,2.39,.9,.4,.06,.48,gold);tube(x,1.9,2.32,.61,.69,steel);for(let i=0;i<5;i++)tube(x,1.66+i*.12,2.32,.64,.047,dark)}
for(const [x,z] of [[-7,-8],[8,7],[8,8.4],[-7,6],[5,-8],[6.2,-8]]){box(x,.10,z,1.15,.2,1.14,wood);box(x,.64,z,1,1.03,1,wood,true);for(const u of [-.44,.44]){box(x+u,.65,z+.51,.10,1.03,.05,rust);box(x+u,.65,z-.51,.10,1.03,.05,rust)}box(x,1.17,z,1.06,.08,1.06,wood);box(x,.69,z+.54,.55,.20,.014,white)}
for(const x of [-10.9,10.9]){tube(x,4.8,-2,.22,19.7,rust,2);for(const z of [-10,-6,-2,2,6])box(x,4.8,z,.65,.63,.19,dark)}
for(const x of [-3,3]){box(x,2.25,-10.95,.24,4.5,.36,steel,true);box(x,4.42,-10.95,.36,.23,.5,gold)}box(0,4.43,-11,6,.34,.5,gold);
box(0,2.25,11.80,24,4.5,.25,concrete);box(0,5.9,11.8,24,3,.25,dark);
const gate={x:8,z:-11.53,width:2.10,height:2.98,depth:.15,lift:0,opening:false};
box(8,3.16,-11.62,2,.37,.19,[.24,.90,.43]);
box(8,-.1,-13.6,2.34,.2,3.3,concrete);for(const side of [-1,1])box(8+side*1.16,1.55,-13.67,.16,3.10,3.3,concrete);
const doorStart=data.length/9;box(gate.x,gate.height/2,gate.z,gate.width,gate.height,gate.depth,steel);box(8.68,1.47,-11.38,.23,.10,.16,gold);for(let i=0;i<10;i++)box(8,.32+i*.24,-11.44,2.04,.026,.036,steel);const doorCount=data.length/9-doorStart;
box(-7,1.02,-7.32,.71,.42,.55,gold);box(-7,1.25,-7.32,.72,.08,.56,dark);box(-7,1.21,-7.03,.43,.09,.035,white);
box(4,1.52,7,.65,1.02,.34,steel,true);box(4,1.70,7.19,.47,.24,.036,dark);for(let j=0;j<3;j++)box(3.87+j*.13,1.43,7.22,.06,.064,.07,j===0?red:gold);
if(real){
 const rubber=[.075,.082,.079],zinc=[.49,.52,.49],enamel=[.34,.37,.33];
 for(const x of [4,7]){
  for(const sign of [-1,1]){const side=x+sign*.997;
   chamfer(side,1.76,1.12,.055,.86,1.38,.018,enamel);
   for(const y of [1.40,2.12])for(const z of [.53,1.72])tube(side+sign*.032,y,z,.028,.025,zinc,0,6);
   box(side+sign*.033,1.77,1.46,.04,.17,.055,dark);
   for(const z of [.25,1.75])chamfer(x+sign*.76,.12,z,.38,.23,.45,.035,rubber);
  }
  chamfer(x-.41,2.39,1.35,.78,.115,.52,.035,dark);
  for(let i=0;i<7;i++)box(x-.69+i*.087,2.455,1.35,.025,.019,.43,zinc);
  box(x+.32,1.88,-.067,.34,.19,.015,zinc);for(let i=0;i<3;i++)box(x+.31,1.84+i*.035,-.077,.25,.009,.008,dark);
 }
 for(const x of [-10.9,10.9])for(const z of [-8,-4,0,4,8]){
  tube(x,4.8,z,.31,.115,zinc,2);tube(x,4.8,z+.13,.31,.095,rust,2);
  for(let i=0;i<6;i++){const a=i*Math.PI/3;tube(x+.263*Math.cos(a),4.8+.263*Math.sin(a),z+.055,.026,.245,zinc,2,6)}
 }
 for(const x of [6.77,9.23]){chamfer(x,1.57,-11.38,.17,3.14,.22,.028,dark);for(const y of [.26,1.15,2.08,2.84])tube(x,y,-11.24,.036,.034,zinc,2,6)}
 // Broken paint strips at the edges of the machine aisle.
 for(let i=0;i<36;i++){const z=-9+i*.52,len=.31+rand()*.18;box(2.46+rand()*.028,.011,z,.074,.009,len,gold)}
}
const buffer=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buffer);g.bufferData(g.ARRAY_BUFFER,new Float32Array(data),g.STATIC_DRAW);g.useProgram(prog);g.enable(g.DEPTH_TEST);for(let i=0;i<3;i++){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,3,g.FLOAT,false,36,i*12)}
const u=Object.fromEntries(['eye','turn','lens','lamp','shift','power','rayOn','boundsLo[0]','boundsHi[0]'].map(n=>[n,g.getUniformLocation(prog,n)]));let x=-1,z=9,yaw=Math.PI,pitch=0,item=false,on=false,done=false,started=false,light=true,last=0;const keys=new Set();
const proxies=[];
function proxy(x,y,z,w,h,d){const center=[x,y,z],half=[w,h,d].map(a=>a/2-.022);proxies.push([center.map((v,i)=>v-half[i]),center.map((v,i)=>v+half[i])]);}
for(const x of [4,7]){proxy(x,.54,1,2.05,1.08,2.25);proxy(x,1.72,1,1.99,1.27,1.96);}
for(const [x,z] of [[-7,-8],[8,7],[8,8.4],[-7,6],[5,-8],[6.2,-8]])proxy(x,.64,z,1,1.03,1);
proxy(-5,.82,-.5,2,.18,15);proxy(gate.x,gate.height/2,gate.z,gate.width,gate.height,gate.depth);
const lo=new Float32Array(proxies.flatMap(p=>p[0])),hi=new Float32Array(proxies.flatMap(p=>p[1]));
$('rayToggle').hidden=!ray;let shadows=ray,shadowDirty=true;$('rayToggle').onclick=()=>{shadows=!shadows;$('rayToggle').textContent=shadows?'射线阴影：开':'射线阴影：关';$('rayToggle').setAttribute('aria-pressed',String(shadows));};
const targets=()=>!on?[4,7,'E · 启动配电箱']:!item?[-7,-7.32,'E · 回收巡检记录']: [8,-10.6,'E · 启动撤离门'];
function interact(){if(done||!started)return;const[a,b]=targets();if(Math.hypot(x-a,z-b)>2.35)return;if(!on)on=true;else if(!item)item=true;else gate.opening=true}
window.addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='KeyE'&&!e.repeat)interact();if(e.code==='KeyF'&&!e.repeat)light=!light;if(started&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code))e.preventDefault()});window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());
$('start').onclick=()=>{started=true;$('overlay').hidden=true;canvas.requestPointerLock?.()};canvas.onclick=()=>{if(started&&!done&&!document.pointerLockElement)canvas.requestPointerLock?.()};document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){yaw+=e.movementX*.0024;pitch=Math.max(-1.25,Math.min(1.25,pitch-e.movementY*.0024))}});
const playerRadius=.24, playerHeight=1.8, exitZ=-13.2;
function blocked(a,b){
 if(Math.abs(a)>11.47||b>11.20||b< -14.8)return true;
 if(b< -11.20&&Math.abs(a-gate.x)>gate.width/2-playerRadius)return true;
 if(Math.abs(b-gate.z)<gate.depth/2+playerRadius&&Math.abs(a-gate.x)<gate.width/2+playerRadius&&gate.lift<playerHeight)return true;
 return solid.some(([x1,x2,z1,z2])=>a>x1-playerRadius&&a<x2+playerRadius&&b>z1-playerRadius&&b<z2+playerRadius);
}
function frame(now){const dt=Math.min(.035,(now-(last||now))/1000);last=now;
 if(started&&!done){if(gate.opening&&gate.lift<3.1){gate.lift=Math.min(3.1,gate.lift+dt*1.6);lo[34]=proxies[11][0][1]+gate.lift;hi[34]=proxies[11][1][1]+gate.lift;shadowDirty=true;}const prevZ=z;yaw+=((+keys.has('ArrowRight'))-(+keys.has('ArrowLeft')))*dt*1.6;pitch=Math.max(-1.25,Math.min(1.25,pitch+((+keys.has('ArrowUp'))-(+keys.has('ArrowDown')))*dt));const v=+keys.has('KeyW')-+keys.has('KeyS'),h=+keys.has('KeyD')-+keys.has('KeyA'),k=dt*(keys.has('ShiftLeft')?5.2:3.25)/Math.max(1,Math.hypot(v,h)),a=x+k*(Math.sin(yaw)*v+Math.cos(yaw)*h),b=z+k*(Math.cos(yaw)*v-Math.sin(yaw)*h);if(!blocked(a,z))x=a;if(!blocked(x,b))z=b;
 const [tx,tz,action]=targets();const dist=Math.hypot(x-tx,z-tz);$('task').textContent=!on?'01 / 恢复供电':!item?'02 / 回收巡检记录':'03 / 穿过撤离门';$('dist').textContent=dist.toFixed(1)+' m';$('prompt').textContent=gate.opening?(gate.lift<playerHeight?'卷门上升中':'穿过卷门完成撤离'):dist<2.35?action:'';
 if(item&&gate.lift>=playerHeight&&prevZ>exitZ&&z<=exitZ&&Math.abs(x-gate.x)<gate.width/2-playerRadius){done=true;document.exitPointerLock?.();$('overlay').hidden=false;$('headline').textContent='撤离完成';$('intro').textContent='电力已恢复 · 巡检记录已带出';$('start').textContent='重新巡检';$('start').onclick=()=>location.reload()}}
 const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio,1.5);if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}g.viewport(0,0,canvas.width,canvas.height);g.clearColor(.086,.103,.108,1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.uniform3f(u.eye,x,1.65,z);g.uniform2f(u.turn,yaw,pitch);g.uniform2f(u.lens,1.35*h/w,1.35);g.uniform3f(u.lamp,Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));g.uniform1f(u.power,light?1:0);if(ray){g.uniform1i(u.rayOn,+shadows);if(shadows&&shadowDirty){shadowDirty=false;g.uniform3fv(u['boundsLo[0]'],lo);g.uniform3fv(u['boundsHi[0]'],hi);}}g.uniform3f(u.shift,0,0,0);g.drawArrays(g.TRIANGLES,0,doorStart);g.drawArrays(g.TRIANGLES,doorStart+doorCount,data.length/9-doorStart-doorCount);g.uniform3f(u.shift,0,gate.lift,0);g.drawArrays(g.TRIANGLES,doorStart,doorCount);requestAnimationFrame(frame)}
requestAnimationFrame(frame);

