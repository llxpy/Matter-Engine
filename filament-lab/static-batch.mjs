// One shared indexed mesh, one vec4 (translation + uniform scale) per stable ID.
export class StaticBatch {
 constructor(gl,vertices,indices,nodes,budget=64*1024*1024){
  if(!(vertices instanceof Float32Array)||vertices.length%6||!(indices instanceof Uint32Array)||indices.some(i=>i>=vertices.length/6))throw Error('网格格式错误');
  this.bytes=vertices.byteLength+indices.byteLength+16*nodes.length;
  if(this.bytes>budget)throw Error('超出缓冲区预算');
  this.gl=gl;this.ids=new Map();this.data=new Float32Array(nodes.length*4);this.dirty=new Set();this.buffers=[];this.count=indices.length;
  nodes.forEach((n,i)=>{if(this.ids.has(n.id))throw Error('重复 ID');this.ids.set(n.id,i);this.set(n)});this.dirty.clear();
  this.vao=gl.createVertexArray();gl.bindVertexArray(this.vao);
  const upload=(target,data,hint)=>{const b=gl.createBuffer();this.buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,data,hint);return b};
  upload(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)}
  upload(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  this.transforms=upload(gl.ARRAY_BUFFER,this.data,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,16,0);gl.vertexAttribDivisor(2,1);gl.bindVertexArray(null);
 }
 set({id,xyz,scale}){
  const i=this.ids.get(id);if(i===undefined||xyz.length!==3||!xyz.every(Number.isFinite)||!(scale>0&&Number.isFinite(scale)))throw Error('变换无效');
  const v=[...xyz,scale];if(v.some((x,j)=>this.data[4*i+j]!==Math.fround(x))){this.data.set(v,4*i);this.dirty.add(i)}
 }
 draw(){const g=this.gl;g.bindVertexArray(this.vao);const changed=this.dirty.size;
  if(changed){g.bindBuffer(g.ARRAY_BUFFER,this.transforms);for(const i of this.dirty)g.bufferSubData(g.ARRAY_BUFFER,i*16,this.data,i*4,4);this.dirty.clear()}
  g.drawElementsInstanced(g.TRIANGLES,this.count,g.UNSIGNED_INT,0,this.ids.size);g.bindVertexArray(null);return changed;
 }
 dispose(){this.gl.deleteVertexArray(this.vao);for(const b of this.buffers)this.gl.deleteBuffer(b)}
}
