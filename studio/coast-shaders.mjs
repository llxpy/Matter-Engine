// Perspective and sun-space projections share the same meter-scale vertex buffer.
const coastCamera = `uniform vec3 eye,rightAxis,upAxis,forwardAxis,sun;
uniform vec2 aperture,res;
uniform float haze,wetness;
uniform bool mirror;
vec3 lightSpace(vec3 p){
 vec3 r=normalize(cross(sun,vec3(0,1,0))),u=cross(r,sun);
 p-=vec3(0,3,-20);
 return vec3(dot(p,r)/68.,dot(p,u)/42.,-dot(p,sun)/185.);
}`;
const coastVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pt;
layout(location=1) in vec3 norm;
layout(location=2) in vec3 rgb;
layout(location=3) in float mat;
${coastCamera}
uniform bool shadowPass;
out vec3 P,N,A;
flat out int kind;
void main(){
 P=pt;N=norm;A=rgb;kind=int(mat+.5);
 if(shadowPass){gl_Position=vec4(lightSpace(pt),1.);return;}
 vec3 q=vec3(pt.x,mirror?-pt.y:pt.y,pt.z)-eye;
 if(kind==12)q+=(rightAxis*norm.x+upAxis*norm.y)*norm.z;
 float z=dot(q,forwardAxis);
 gl_Position=vec4(vec2(dot(q,rightAxis),dot(q,upAxis))/aperture,z*1.00019-.18,z);
}`;
const coastAtmos = `
uniform sampler2D grainTex;
float noise2(vec2 p){return texture(grainTex,p/256.).r;}
float hash21(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec3 warm=vec3(1.,.57,.32);
vec3 horizon(vec3 d){float h=pow(max(0.,dot(sun,d)),5.);return mix(vec3(.63,.608,.695),vec3(1.,.68,.45),h);}
vec3 sky(vec3 d){
 float c=max(dot(d,sun),0.),y=max(0.,d.y),day=smoothstep(.1,.65,sun.y);
 vec3 zenith=mix(vec3(.105,.215,.407),vec3(.11,.39,.70),day);
 vec3 col=mix(horizon(d),zenith,1.-exp(-y*3.9));
 col+=vec3(.34,.17,.054)*pow(c,12.)+vec3(.42,.24,.10)*pow(c,130.);
 return col;
}
vec3 finish(vec3 c){
 c=max(c,vec3(0.));c=(c-.35)*1.075+.35;
 float v=length((gl_FragCoord.xy/res-.5)*vec2(1.,.77));
 return c*(1.-v*v*.35)+(hash21(gl_FragCoord.xy)-.5)*.008;
}`;
const coastSky = `#version 300 es
precision highp float;
${coastCamera}
${coastAtmos}
in vec2 pos;out vec4 frag;
void main(){
 vec3 d=normalize(forwardAxis+rightAxis*pos.x*aperture.x+upAxis*pos.y*aperture.y);if(mirror)d.y=-d.y;
 float alignSun=max(dot(sun,d),0.);vec3 c=sky(d);
 vec2 p=d.xz/(max(d.y,0.)+.037)*vec2(1.85,3.25)+17.;
 float field=.48*noise2(p)+.27*noise2(p*2.28)+.14*noise2(p*5.1)+.075*noise2(p*11.2)+.035*noise2(p*24.0);
 float clouds=smoothstep(.47,.70,field)*smoothstep(.014,.20,d.y);
 vec3 cloud=mix(vec3(1.,.675,.535),vec3(.36,.344,.48),smoothstep(.50,.78,field));
 cloud=mix(cloud,vec3(.85,.89,.94),smoothstep(.12,.65,sun.y));c=mix(c,cloud,clouds*.87);
 float delta=length(sun-d);
 c+=vec3(.33,.235,.155)*exp(-delta*14.)+vec3(1.,.89,.72)*(1.-smoothstep(.018,.020,delta));
 c+=vec3(.13,.065,.04)*pow(alignSun,75.);
 frag=vec4(finish(c),1.);
}`;
const coastFragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${coastCamera}
${coastAtmos}
in vec3 P,N,A;flat in int kind;
uniform sampler2D mirrorTex;
uniform sampler2DShadow shadowTex;
uniform bool highQuality;
uniform vec2 vehicles[18];
uniform int carCount;
out vec4 frag;
float sunShade(vec3 n){
 vec3 q=.5+.5*lightSpace(P+n*.037);if(any(greaterThan(abs(q-.5),vec3(.499))))return 1.;
 q.z-=.00019;float s=texture(shadowTex,q);
 if(highQuality){vec2 o=vec2(.00052,.00036);s=(s+texture(shadowTex,q+vec3(o,0.))+texture(shadowTex,q-vec3(o,0.))+texture(shadowTex,q+vec3(-o.y,o.x,0.))+texture(shadowTex,q+vec3(o.y,-o.x,0.)))*.2;}
 return mix(s,1.,smoothstep(.415,.5,max(abs(q.x-.5),abs(q.y-.5))));
}
void main(){
 if(kind==12){float falloff=length(N.xy);frag=vec4(A*(.39*exp(-5.*falloff)+.28*exp(-32.*falloff)),1.);return;}
 vec3 cameraPos=eye;if(mirror)cameraPos.y=-eye.y;
 vec3 v=normalize(cameraPos-P);float dist=distance(cameraPos,P);
 vec3 n=dot(N,v)<0.?-N:N;
 vec3 albedo=A;
 float shade=sunShade(n),facing=max(dot(n,sun),0.);
 float lit=mix(.46,1.,shade),sunset=1.-smoothstep(.06,.6,sun.y);
 vec3 sunColor=mix(vec3(1.,.945,.84),vec3(1.,.62,.38),sunset);
 vec3 diffuse=vec3(.40,.44,.565)*(.82+n.y*.27)+sunColor*shade*facing*.96;
 vec3 col=albedo*diffuse;
 vec3 R=reflect(-v,n);float graze=pow(1.-max(dot(v,n),0.),4.);
 vec2 facade=vec2(abs(n.x)>.5?P.z:P.x,P.y);
 if(kind==1||kind==2||kind==7){
 bool sea=kind==2;vec2 p=P.xz;float detail=noise2(p*28.);float grit=hash21(floor(p*196.));
 float small=noise2(p*vec2(6.,8.))*.65+.35*detail;
 float pools=smoothstep(.29,.62,noise2(p*.69)*.6+.26*noise2(p*2.9)+.14*small);
 float coat=sea?1.:wetness*mix(.36,1.,pools);
 float ripples=noise2(p*vec2(1.33,6.4))-.5;
 vec2 warp=vec2(noise2(p*8.3)-.5,small-.5);
 if(sea)warp=vec2(ripples*.8,ripples+small*.4-.2);
 vec2 uv=gl_FragCoord.xy/res;
 uv+=warp*(sea?.062:.034-.024*coat)*clamp(10./dist,.2,1.);
 vec3 ref=sky(R);if(highQuality&&!mirror){ref=texture(mirrorTex,clamp(uv,.002,.998)).rgb;
 if(!sea){vec2 off=vec2(.0006,.003*(1.2-coat));ref=(ref*2.+texture(mirrorTex,uv+off).rgb+texture(mirrorTex,uv-off).rgb)*.25;}}
 float asphalt=.61+.53*detail+.25*grit+.20*noise2(p*.4);
 float fresnel=.16+.67*pow(1.-clamp(v.y,0.,1.),2.8);
 float tire=abs(fract((p.x+1.1)/3.9)-.5);asphalt*=1.-.22*smoothstep(.21,.26,tire)*(1.-smoothstep(.30,.35,tire));
 if(kind==7)asphalt*=smoothstep(.04,.28,grit+.44*detail);
 col=albedo*asphalt*(diffuse+.08);
 if(sea)col=albedo*(.74+ripples*.42);
 col=mix(col,ref,coat*fresnel*(kind==7?.52:sea?.82:.87));
 vec3 perturbed=normalize(n+vec3(warp.x,0.,warp.y)*(sea?.34:.052));
 float spark=max(dot(reflect(-v,perturbed),sun),0.);
 col+=sunColor*shade*coat*(.25*pow(spark,65.)+1.4*pow(spark,1500.));
 if(!sea){
  for(int i=0;i<18;i++){if(i>=carCount)break;
   vec2 delta=abs(p-vehicles[i]);float r=length(max(delta-vec2(.75,1.81),vec2(0.)));
   col*=.23+.77*smoothstep(.0,.76,r);
   float tail=length((delta-vec2(.61,2.64))*vec2(2.,.61));
   col+=vec3(1.,.06,.02)*coat*.27*exp(-tail*3.1);
  }
  col+=vec3(.18,.112,.062)*wetness*exp(-.09*abs(P.x-6.))*pow(max(0.,sin(P.z*.275+P.x*.034)),8.)*.42;
 }
 }else if(kind==3||kind==8){
 vec2 q=facade/vec2(kind==8?1.72:2.34,3.);vec2 uv=fract(q);float a=hash21(floor(q)+floor(P.xz*.01));
 float bars=step(.055,uv.x)*step(.15,uv.y)*step(uv.y,.925);
 vec3 glass=mix(vec3(.047,.077,.126),sky(R)*vec3(.71,.82,.92),.19+graze*.62+a*.16);
 if(kind==3&&P.y<1.8)glass=vec3(.029,.056,.09)+sky(R)*(.27+.51*graze)+vec3(.15,.08,.07)*smoothstep(.25,.78,R.y);
 else if(a>.73)glass=vec3(1.,.63,.32)*(.46+.62*a)*(.84+.14*sin(uv.x*26.));
 if(kind==3&&P.y<3.6&&P.y>1.8)glass+=vec3(.34,.16,.05)*pow(max(sin(P.y*3.),0.),16.);
 col=mix(col*.82,glass,bars);
 }else if(kind==4){col=albedo*1.76+vec3(.13,.04,.02);}
 else if(kind==5){col=albedo*(vec3(.45,.49,.44)+sunColor*(.37+.82*abs(dot(sun,n)))*shade)*(.64+.34*noise2(P.xz*4.));}
 else if(kind==9){col+=sky(R)*(.16+.64*graze)+sunColor*shade*pow(max(dot(R,sun),0.),110.)*.96;}
 else if(kind==10||kind==6){
 vec2 q=abs(n.y)>.65?P.xz:facade;col*=.925+.096*noise2(q*3.)+.053*noise2(q*48.);
 if(n.y>.8&&P.y<.35){vec2 tile=fract(q*.74);col*=.82+.18*smoothstep(.0,.022,min(tile.x,tile.y));col+=vec3(.12)*wetness*graze;}
 }else if(kind==11){col*=.72+.31*noise2(facade*vec2(7.,27.));}
 if(P.y>.02&&kind!=4&&kind!=2)col*=.69+.31*smoothstep(0.,1.15,P.y);
 float fog=1.-exp(-dist*haze*(.0031+.0011*sunset));
 col=mix(col,horizon(-v),clamp(fog,0.,.965));
 col+=vec3(.38,.174,.064)*pow(max(dot(-v,sun),0.),32.)*(.18+fog*.47);
 frag=vec4(finish(col),1.);
}`;
export { coastSky, coastFragment, coastVertex };
