// A single orthogonal half-section to the right of the Y axis, in millimetres.
export function profile(text,density){
 const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/),points=[];
 let section='',entity='',units,closed=false,count,found=0,x,previous='',eof=false;
 const bad=msg=>{throw Error(msg)};
 for(let i=0;i<lines.length;i+=2){
  const code=lines[i].trim(),v=lines[i+1]?.trim();if(v===undefined||!/^\d+$/.test(code))bad('DXF 组码不完整');
  const num=()=>{if(!v||!Number.isFinite(Number(v)))bad('非数值坐标');return Number(v)};
  if(previous==='SECTION'&&code==='2')section=v;
  if(previous==='$INSUNITS'&&code==='70')units=num();
  previous=(code==='0'||code==='9')?v:'';
  if(code==='0'){
   entity=v;if(v==='EOF')eof=true;
   if(v==='ENDSEC')section='';
   if(section==='ENTITIES'&&(v!=='LWPOLYLINE'||++found>1))bad('请只保留一个闭合 LWPOLYLINE 剖面');
   continue;
  }
  if(section!=='ENTITIES'||entity!=='LWPOLYLINE')continue;
  if(code==='70')closed=!!(num()&1);
  if(code==='90')count=num();
  if(code==='10'){if(x!==undefined)bad('顶点缺 Y');x=num()}
  if(code==='20'){if(x===undefined)bad('顶点缺 X');points.push([x,num()]);x=undefined}
  if((['42','43','40','41','38','39','210','220','67'].includes(code)&&num()!==0)||(code==='230'&&num()!==1))bad('仅支持模型空间 XY 平面、零宽直线剖面');
 }
 if(!eof||found!==1||!closed||count!==points.length||count<4||count>256||x!==undefined)bad('需完整闭合的 4–256 顶点剖面');
 if(units!==4)bad('请将 DXF 单位明确设为毫米');
 const ys=[...new Set(points.map(p=>p[1]))].sort((a,b)=>a-b),edges=points.map((p,i)=>[p,points[(i+1)%count]]);
 for(const [[a,b],[c,d]] of edges)if(a<=0||(a===c)===(b===d))bad('剖面须位于 Y 轴右侧且仅含水平、竖直边');
 const parts=[];let bore;
 for(let i=1;i<ys.length;i++){
  const lo=ys[i-1],hi=ys[i];
  const xs=edges.filter(([[,a],[,b]])=>Math.min(a,b)<=lo&&Math.max(a,b)>=hi).map(([p])=>p[0]).sort((a,b)=>a-b);
  if(xs.length!==2||xs[0]>=xs[1]||bore!==undefined&&bore!==xs[0])bad('需要单一等径贯穿孔');
  bore=xs[0];const last=parts.at(-1);if(last?.[0]===xs[1])last[1]+=hi-lo;else parts.push([xs[1],hi-lo]);
 }
 if(!Number.isFinite(density)||density<=0||density>100000)bad('请填写有效密度');
 const fmt=v=>Number(v.toFixed(9));return [`变量 内径 ${fmt(bore*2)}`,...parts.map(([r,h])=>`轴段 ${fmt(r*2)} ${fmt(h)}`),'通孔 内径',`密度 ${density}`].join('\n');
}
