// The shader is fixed. Model output supplies numbers and colors, never GLSL.
const sceneVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 base;
layout(location=3) in vec3 accent;
layout(location=4) in vec4 pattern;
layout(location=5) in vec4 surface;
layout(location=6) in float selected;
layout(location=7) in float partSlot;
layout(std140) uniform PartTransforms { vec4 poses[512]; };
uniform vec3 center;
flat out vec2 turn;
uniform bool shadowPass;
uniform vec4 camera,screen;
uniform vec2 depth;
out vec3 P,N,A,B;
out vec4 pat,shade;
out vec2 uv;
out float chosen;
void main(){
 int iPart=2*int(partSlot);
 vec4 origin=poses[iPart],current=poses[iPart+1];
 vec3 pivot=origin.xyz,shift=current.xyz;
 turn=vec2(origin.w,current.w);
 if(all(equal(turn,vec2(0.)))){gl_Position=vec4(2.,2.,2.,1.);return;}
 mat2 rot=mat2(turn.x,turn.y,-turn.y,turn.x);
 vec3 world=vertex-pivot;
 world.xz=rot*world.xz;world+=shift;
 if(shadowPass){world.xz+=vec2(.52,-.37)*world.y;world.y=0.;}
 vec3 v=world-center;v.y*=depth.x;
 float side=dot(v.xz,vec2(camera.x,-camera.y));
 float farZ=dot(v.xz,camera.yx);
 gl_Position=vec4(screen.xy+vec2(side,v.y*camera.z-farZ*camera.w)*screen.zw,-(farZ*camera.z+v.y*camera.w)/depth.y,1.);
 P=vertex;N=normal;N.xz=rot*N.xz;A=base;B=accent;pat=pattern;shade=surface;chosen=selected;
 int i=gl_VertexID%4;uv=vec2(i==1||i==2?1.:0.,i>=2?1.:0.);
}`;
const sceneFragment = `#version 300 es
precision highp float;
in vec3 P,N,A,B;
in vec4 pat,shade;
in vec2 uv;
in float chosen;
uniform vec4 camera;
uniform bool wire,lattice,shadowPass;
flat in vec2 turn;
out vec4 outputColor;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise3(vec3 p){
 vec3 q=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 vec3 x=vec3(1,0,0),y=x.zxy,z=x.yzx;
 return mix(mix(mix(hash(q),hash(q+x),u.x),mix(hash(q+y),hash(q+y+x),u.x),u.y),mix(mix(hash(q+z),hash(q+z+x),u.x),mix(hash(q+y+z),hash(q+y+z+x),u.x),u.y),u.z);
}
void main(){
 if(shadowPass){outputColor=vec4(.025,.056,.083,.48);return;}
 vec3 p=P*pat.y+mod(pat.w,997.)*vec3(.53,1.93,.71);
 float n=noise3(p*2.)*.67+noise3(p*5.)*.24+noise3(p*12.)*.09;
 float grain=hash(floor(p*15.));
 int kind=int(pat.x+.5);float t=0.;
 if(kind==1)t=smoothstep(.23,.77,n*.83+grain*.17);
 if(kind==2)t=pow(.5+.5*sin(27.*length(p.yz+4.)+7.*n),3.);
 if(kind==3)t=pow(.5+.5*cos(6.*p.x+2.*p.y+3.*p.z+11.*n),4.);
 if(kind==4)t=pow(1.-abs(sin(7.*n+p.z*2.+p.x)),5.)+.22*n;
 if(kind==5)t=.24*hash(floor(p*vec3(3.,160.,125.)))+.21*n;
 if(kind==6)t=pow(.5+.5*sin(16.*p.z+8.*n+sin(p.x*4.)),6.);
 if(kind==7)t=.28*grain+.23*n;
 if(kind==8)t=.5*step(.86,fract(p.x*2.))+.24*n;
 vec3 color=mix(A,B,clamp(t*pat.z,0.,1.));
 if(kind==9&&abs(N.y)<.5){vec2 q=abs(uv-.5);if(q.x<.39&&q.y<.235)color=q.x>.33||q.y>.18||min(q.x,q.y)<.033?A*.48:vec3(1.,.85,.53);}
 float relief=(kind==0?0.:shade.w)*(n+t*.2);
 mat2 rot=mat2(turn.x,turn.y,-turn.y,turn.x);
 vec3 dx=dFdx(P),dy=dFdy(P);
 dx.xz=rot*dx.xz;dy.xz=rot*dy.xz;
 vec3 normal=normalize(N-normalize(dx)*clamp(dFdx(relief)/max(length(dx),.001),-.7,.7)-normalize(dy)*clamp(dFdy(relief)/max(length(dy),.001),-.7,.7));
 vec3 viewDir=vec3(camera.y*camera.z,camera.w,camera.x*camera.z);
 vec3 light=normalize(vec3(-.52,1.,.37));
 float shine=pow(max(0.,dot(normal,normalize(light+viewDir))),mix(144.,4.,shade.x));
 float rim=pow(1.-clamp(dot(normal,viewDir),0.,1.),3.);
 float diffuse=.67+.42*max(dot(normal,light),0.)+.07*normal.y;
 color=color*(diffuse+shade.z)+mix(vec3(1.),A,shade.y)*(shine*(1.-shade.x)*(.24+.78*shade.y)+rim*.24*shade.y);
 vec2 edge=min(uv,1.-uv)/max(fwidth(uv),vec2(.00001));float dist=min(edge.x,edge.y);
 if(lattice&&N.y>.5){
  float seam=1.-smoothstep(.0,1.1,dist);
  color*=1.-seam*.44;
  color+=vec3(.085)*smoothstep(.6,1.3,dist)*(1.-smoothstep(1.4,2.6,dist));
 }
 if(wire)color=mix(color,vec3(.63,.8,.94),1.-smoothstep(.2,1.15,dist));
 if(chosen>.5)color=mix(color,vec3(.51,1.,.80),.08+.8*(1.-smoothstep(.4,1.6,dist)));
 outputColor=vec4(color,1.);
}`;
const gridVertex = `#version 300 es
out vec2 pos;
void main(){pos=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(pos,0.,1.);}`;
const gridFragment = `#version 300 es
precision highp float;
in vec2 pos;
uniform vec4 camera,screen;
uniform vec3 center;
uniform float stepSize;
out vec4 outputColor;
void main(){
 vec3 color=mix(vec3(.256,.316,.382),vec3(.118,.151,.197),smoothstep(0.,1.6,length(pos)));
 if(stepSize>0.){
 vec2 v=(pos-screen.xy)/screen.zw;
 float d=(-v.y-center.y*camera.z)/camera.w;
 vec2 p=(center.xz+vec2(v.x*camera.x+d*camera.y,-v.x*camera.y+d*camera.x))/stepSize;
 vec2 w=max(fwidth(p),vec2(.0001));vec2 edge=abs(fract(p+.5)-.5)/w;
 color+=vec3(.06,.08,.10)*(1.-smoothstep(.0,.87,min(edge.x,edge.y)));
 color+=vec3(.11,.0,.0)*(1.-smoothstep(.0,1.,abs(p.y)/w.y));color.b+=.12*(1.-smoothstep(.0,1.,abs(p.x)/w.x));}
 outputColor=vec4(color,1.);
}`;
function linkProgram(gl, vs, fs) {
  const program = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  return program;
}
function hardwareContext(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    depth: true,
    antialias: true,
    failIfMajorPerformanceCaveat: true,
    powerPreference: "high-performance",
  });
  const info = gl?.getExtension("WEBGL_debug_renderer_info"),
    name = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  if (
    !name ||
    /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b|lavapipe|swrast|mesa offscreen/i.test(
      name,
    )
  )
    throw Error(
      "需要可识别的 WebGL 2 硬件显卡。请启用浏览器硬件加速，使用支持的驱动后重新打开。",
    );
  canvas.dataset.gpu = name;
  return gl;
}
export {
  linkProgram,
  hardwareContext,
  sceneVertex,
  sceneFragment,
  gridVertex,
  gridFragment,
};
