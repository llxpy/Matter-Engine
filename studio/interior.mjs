// Visibility from a filtered occupancy field; static volume in workshop coordinates.
const interiorShader = `
uniform highp sampler3D occupancy;
uniform sampler2D labels;
uniform sampler2DShadow benchShadow;
float benchVisibility(vec3 p){
 vec4 clip=benchProjection(p);
 if(clip.w<.05)return 0.;
 vec3 coord=clip.xyz/clip.w*.5+.5;
 float edge=max(abs(coord.x-.5),abs(coord.y-.5));
 if(edge>.5||coord.z>1.)return 0.;
 coord.z-=.000096;
 float sum=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)sum+=texture(benchShadow,coord+vec3(float(i),float(j),0.)*.00112);
 return sum*(1.-smoothstep(.34,.5,edge))/9.;
}
uniform float benchPower,patina;
float occluded(vec3 local,vec3 n,float scale){
 vec3 uv=(local+vec3(5.33,.35,1.)+n*(.032+.019*exp2(scale)))*vec3(24./256.,24./128.,24./256.);
 return textureLod(occupancy,uv,scale).r;
}
vec3 bulb(vec3 point,vec3 color,vec3 pos,vec3 n,vec3 v,float spec){
 vec3 d=point-pos;float range=dot(d,d);vec3 l=normalize(d);
 float shine=pow(max(0.,dot(normalize(l+v),n)),mix(16.,87.,spec));
 return color*(max(0.,dot(l,n))+.125+spec*shine*1.85)/(.67+range);
}
vec3 shopLight(vec3 normal,vec3 view,float shade,vec3 sunlight){
 vec3 pos=P.zyx-vec3(13.5,.2,11.),n=normal.zyx,v=view.zyx;
 vec2 q=abs(n.y)>.65?pos.xz:abs(n.x)>.65?pos.zy:pos.xy;
 float grit=noise2(q*223.),fine=noise2(q*68.),coarse=noise2(q*4.6);
 float stain=noise2(q*1.42)*.42+coarse*.24+noise2(q*16.)*.18+fine*.1+grit*.06;
 vec3 base=A;
 if(kind==20)return A*1.9*(pos.y>2.33&&pos.y<2.47?benchPower:1.);
 if(kind==21){
  float row=floor(A.b*255.+.5);
  float width=row==1.?.25:row==2.?.5:row==3.?.75:row==4.?.31:row==5.?.69:1.;
  base=texture(labels,vec2(width*(.005+.99*A.r),(row+.01+.98*A.g)/6.)).rgb;
  if(row==2.)return base*vec3(.95,1.38,1.08);
 }
 float occ=occluded(pos,n,1.)*.47+occluded(pos,n,2.3)*.79+occluded(pos,n,3.7)*.92+occluded(pos,n,5.)*.6;
 float ao=exp(-2.1*occ);
 float spec=.17;
 if(kind==25||kind==26){
  vec3 delta=pos-vec3(-.47,1.36,6.129);
  vec2 uv=vec2(atan(delta.y,delta.x)*.25,delta.z+length(delta.xy));
  float grain=noise2(uv*445.), pits=noise2(uv*118.);
  float bevel=1.-max(max(abs(n.x),abs(n.y)),abs(n.z));
  float chips=patina*smoothstep(.61,.76,.31*grain+.4*pits+.29*coarse+bevel*.49);
  base=mix(base,vec3(.58,.46,.323),chips);
  base*=.78+.21*grain+.21*pits;
  vec3 rough=vec3(grain-.5,noise2(uv*371.)-.5,noise2(uv*403.)-.5);
  n=normalize(n+rough*(kind==25?.145:.045));
  spec=kind==26?.86:.52;
  float rr=length(delta.xy);
  if(delta.z>.174&&delta.z<.681&&rr<.287)ao*=.29+.71*smoothstep(.251,.285,rr);
  if(delta.z<.0&&delta.z>-.017)ao*=.58+.42*smoothstep(.019,.033,length(vec2(rr-.241,sin(6.*atan(delta.y,delta.x))*.041)));
 }else if(kind==15||kind==23){
  vec2 tile=abs(fract((q+.062)/vec2(1.94,1.53))-.5);
  float joint=smoothstep(.496,.5,max(tile.x,tile.y));
  base*=.45+stain*.79+grit*.24+.23*fine;
  base*=1.-.49*joint;
  base*=1.-patina*(.25*(1.-smoothstep(.0,.23,pos.y))*(1.-abs(n.y))+.43*(1.-smoothstep(.28,.46,stain)));
  if(n.y>.75){
   float trail=abs(abs(pos.x+.086*sin(pos.z*.6))-.91);
   base*=1.-.28*(1.-smoothstep(.068,.18,trail))*patina;
   float oil=smoothstep(.515,.614,stain+.09*sin(q.x*2.))*patina;
   spec+=oil*.64;base*=1.-oil*.32;
   if(kind==23&&stain<.408*patina)discard;
  }
 }else if(kind==16||kind==17||kind==22||kind==24){
  spec=kind==17?.76:.41;
  if(kind==22)base*=mix(.17,1.,step(.5,fract((pos.x+pos.y)*2.9)));
  if(kind==24)base*=.19+.81*smoothstep(.124,.21,length(fract(q*23.)-.5));
  float scar=noise2(q*vec2(11.,351.));
  float rust=1.-smoothstep(.242,.369,stain+.11*(scar-.5));
  base=mix(base,vec3(.44,.217,.079)*(.55+.69*grit),rust*patina);
  base*=.78+.22*fine+.17*grit;
  base+=.16*smoothstep(.88,.99,scar)*patina;
 }else if(kind==18){
  float grain=noise2(vec2(q.x*2.,q.y*135.+coarse));
  base*=.66+.39*grain+.19*stain+.12*fine;
 }
 if(kind!=21)base*=1.+patina*(.47*(stain-.5)+.096*(grit-.5));
 vec3 light=vec3(.275,.332,.38)*(.88+.23*n.y);
 light+=sunlight*max(dot(n,sun.zyx),0.)*shade*1.1;
 light+=vec3(1.,.59,.35)*(.22+.59*max(0.,-n.z))*exp(-.325*max(0.,pos.z));
 light+=bulb(vec3(clamp(pos.x,-3.12,-1.88),3.16,2.58),vec3(1.18,1.91,2.15),pos,n,v,spec);
 light+=bulb(vec3(clamp(pos.x,.5,1.81),3.16,4.48),vec3(1.35,2.25,2.54),pos,n,v,spec);
 // Warm indirect spill off the timber and pegboard.
 float bounce=exp(-.65*abs(pos.x+.23)-1.55*abs(pos.z-7.14)-.96*abs(pos.y-2.36));
 light+=vec3(1.12,.541,.179)*benchPower*bounce*(.63-.37*n.z);
 float visibility=benchVisibility(P+normal*.0028);
 light+=bulb(vec3(clamp(pos.x,-.9,.54),2.34,6.15),vec3(2.86,1.79,.84)*benchPower,pos,n,v,spec)*(.24+.76*visibility);
 vec3 rgb=base*light*ao;
 if(kind==25||kind==26){
  vec3 r=reflect(-v,n);vec3 src=vec3(clamp(pos.x,-.93,.62),2.346,6.16);
  float specular=pow(max(.0,dot(r,normalize(src-pos))),kind==26?49.:24.);
  vec3 env=mix(vec3(.055,.041,.033),vec3(.46,.55,.62),smoothstep(-.24,.85,r.y));
  env+=vec3(.41,.34,.26)*smoothstep(.71,.98,-r.z);
  env+=vec3(1.,.81,.54)*specular*benchPower*visibility;
  float fres=pow(1.-clamp(dot(n,v),0.,1.),4.);
  rgb+=env*(kind==26?.61:.17+fres*.49)*ao;
 }
 if(kind==18&&n.y>.7){
  vec2 d=abs(pos.xz-vec2(-.47,6.5));
  float feet=length(max(abs(vec2(d.x-.191,d.y))-vec2(.077,.342),0.));
  rgb*=.32+.68*smoothstep(.0,.048,feet);
 }
 rgb+=spec*vec3(.35,.4,.42)*pow(1.-clamp(dot(n,v),0.,1.),3.)*ao;
 rgb+=vec3(.06,.096,.125)*(1.-exp(-.038*length(P-eye)));
 return rgb/sqrt(1.+rgb*rgb*.64);
}`;
export { interiorShader };
