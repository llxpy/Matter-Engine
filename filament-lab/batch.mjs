import {StaticBatch} from './static-batch.mjs';
const $=id=>document.getElementById(id),g=$('view').getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});
function main(){
 const ext=g?.getExtension('WEBGL_debug_renderer_info'),gpu=ext&&g.getParameter(ext.UNMASKED_RENDERER_WEBGL);
 if(!gpu||/swiftshader|llvmpipe|software|\bwarp\b/i.test(gpu))throw Error('需要硬件 GPU');$('gpu').textContent=gpu;
 const program=g.createProgram();function shader(type,src){const s=g.createShader(type);g.shaderSource(s,'#version 300 es\n'+src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));g.attachShader(program,s)}
 shader(g.VERTEX_SHADER,`layout(location=0) in vec3 p;layout(location=1) in vec3 normal;layout(location=2) in vec4 t;out vec3 color;
 void main(){vec3 v=p*t.w+t.xyz;float x=v.x*.0186;float y=v.z*.017+v.y*.033;
 gl_Position=vec4(x*(1.-v.z*.001),y-.06,v.z*.009-v.y*.03,1.);
 color=(t.y>3.?vec3(1.,.53,.12):mix(vec3(.12,.37,.42),vec3(.63,.89,.79),t.y*.4))*(.55+.45*dot(normal,normalize(vec3(-.45,.9,-.6))));}`);
 shader(g.FRAGMENT_SHADER,`precision highp float;in vec3 color;out vec4 c;void main(){c=vec4(color,1.);}`);g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));g.useProgram(program);g.enable(g.DEPTH_TEST);g.clearColor(.055,.095,.12,1);
 const v=[],idx=[];for(let i=0;i<3;i++)for(const sign of [-1,1]){const k=v.length/6;for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const n=[0,0,0];n[i]=sign;const p=n.slice();p[(i+1)%3]=a;p[(i+2)%3]=b;v.push(...p.map(x=>x*.39),...n)}idx.push(k,k+1,k+2,k,k+2,k+3)}
 const nodes=Array.from({length:10000},(_,id)=>{const x=id%100-49.5,z=Math.floor(id/100)-49.5;return {id,xyz:[x,1.2+Math.cos(Math.hypot(x,z)*.37),z],scale:1}});
 const batch=new StaticBatch(g,new Float32Array(v),new Uint32Array(idx),nodes);let high=false;
 function run(){const times=[];let last=0,frame=0,changed=0;$('again').disabled=true;$('result').textContent='采样中…';
 function render(now){if(frame===15){high=!high;batch.set(high?{id:5050,xyz:[.5,4,.5],scale:3}:nodes[5050])}
 if(frame>15)times.push(now-last);last=now;frame++;g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);changed+=batch.draw();if(times.length<120)return requestAnimationFrame(render);
 if(g.getError()!==g.NO_ERROR)throw Error('GPU 调用失败');const mean=times.reduce((a,b)=>a+b)/120,p95=times.sort((a,b)=>a-b)[113];
 $('result').innerHTML=`网格与实例缓冲 · ${batch.bytes.toLocaleString()} B<br>变更 ${changed} 项 · 写入 ${changed*16} B<hr>120 帧平均间隔<strong>${mean.toFixed(2)} ms</strong>P95 · ${p95.toFixed(2)} ms<hr>`;$('again').disabled=false}
 requestAnimationFrame(render)}$('again').onclick=run;run();
}
try{main()}catch(e){$('result').textContent=e.message;throw e}
