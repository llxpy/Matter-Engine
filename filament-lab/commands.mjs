const colors={靛蓝:'#4338ca',蓝:'#2563eb',红:'#dc2626',绿:'#16a34a',橙:'#f59e0b',白:'#ffffff',黑:'#151515'};
export function parse(text){
 return text.trim().split(/[；;。\n]+/).filter(Boolean).map(line=>{
 const s=line.replace(/\s/g,'');let m;
 if((m=s.match(/^(?:添加|新建|创建)(?:一个)?(靛蓝|蓝|红|绿|橙|白|黑)?色?(?:方块|正方体|均质块)$/)))return {op:'block',color:colors[m[1]]||'#619fae'};
 if((m=s.match(/^(?:把)?(?:第(\d+)个(?:对象)?|选中(?:对象)?)?(?:向|往)(左|右|上|下|前|后)(?:移动|移)?(\d+(?:\.\d+)?)米?$/)))return {op:'move',target:m[1]?Number(m[1]):0,delta:[['右','左'],['上','下'],['后','前']].map(([a,b])=>m[2]===a?+m[3]:m[2]===b?-m[3]:0)};
 if((m=s.match(/^(?:把)?(?:第(\d+)个(?:对象)?|选中(?:对象)?)?(?:改成|设为|涂成)(靛蓝|蓝|红|绿|橙|白|黑)色?$/)))return {op:'paint',target:m[1]?Number(m[1]):0,color:colors[m[2]]};
 throw Error('无法识别：'+line);
 });
}
export async function requestModel(text,model,base,key){
 const system='仅输出 JSON 数组，最多 16 条。创建长方体 {"op":"box","size":[1,2,1],"at":[0,0,0],"color":"#1199aa"}，size为XYZ全长，at为中心。创建方块 {"op":"block","color":"#4338ca"}，相对移动 {"op":"move","target":0,"delta":[1,0,0]}，改色 {"op":"paint","target":0,"color":"#ff0000"}。target 为对象编号，0 表示当前所选或刚创建的对象。右上后对应 XYZ 正方向。不支持则输出 []。';
 const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',credentials:'omit',signal:AbortSignal.timeout(40000),body:JSON.stringify({model,base,key,messages:[{role:'system',content:system},{role:'user',content:text}]})});
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('请通过 Start-Scene.cmd 启动新版编辑器');
 const answer=await r.json();if(!r.ok)throw Error(answer);
 try{return JSON.parse(answer.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}catch{throw Error('模型未返回可用的 JSON 指令')}
}
export function validate(commands){
 if(!Array.isArray(commands)||!commands.length||commands.length>16)throw Error('需要 1–16 条有效指令');
 for(const c of commands){
 const keys=c?.op==='box'?'at,color,op,size':c?.op==='block'?'color,op':c?.op==='paint'?'color,op,target':c?.op==='move'?'delta,op,target':'';
 if(!keys||Object.keys(c).sort().join()!==keys)throw Error('不支持的操作或参数');
 if(c.op==='box'&&(!Array.isArray(c.size)||c.size.length!==3||!c.size.every(x=>Number.isFinite(x)&&x>=.01&&x<=100)||!Array.isArray(c.at)||c.at.length!==3||!c.at.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000)))throw Error('长方体尺寸或中心无效');
 if(!['block','box'].includes(c.op)&&(!Number.isSafeInteger(c.target)||c.target<0))throw Error('编号无效');
 if(c.op==='move'){if(!Array.isArray(c.delta)||c.delta.length!==3||!c.delta.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000))throw Error('位移无效')}
 else if(typeof c.color!=='string'||!/^#[a-f0-9]{6}$/i.test(c.color))throw Error('颜色无效');
 }return commands;
}
