import json,struct,random,math,io
from pathlib import Path
from PIL import Image
r=random.Random(42);im=Image.new('RGB',(256,256));p=[]
for y in range(256):
 for x in range(256):
  q=90+8*math.sin(x/256*2*math.pi)+6*math.cos((y+x)/256*4*math.pi)+r.gauss(0,5)
  if x<2 or y<2:q*=.61
  p.append(tuple(round(q+k) for k in (9,5,0)))
im.putdata(p);png=io.BytesIO();im.save(png,format='PNG')
verts=[-6,0,-6,-6,0,6,6,0,6,6,0,-6];blob=struct.pack('<32f',*verts,*([0,1,0]*4),0,0,0,12,12,12,12,0)+struct.pack('<6H',0,1,2,0,2,3)+png.getvalue();size=len(blob)
j=dict(asset={'version':'2.0'},scene=0,scenes=[{'nodes':[0]}],nodes=[{'mesh':0}],meshes=[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'TEXCOORD_0':2},'indices':3,'material':0}]}],materials=[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.86}}],textures=[{'source':0}],images=[{'bufferView':4,'mimeType':'image/png'}],buffers=[{'byteLength':size}],bufferViews=[{'buffer':0,'byteOffset':o,'byteLength':n} for o,n in [(0,48),(48,48),(96,32),(128,12),(140,size-140)]],accessors=[{'bufferView':i,'componentType':5126 if i<3 else 5123,'count':4 if i<3 else 6,'type':t} for i,t in enumerate(['VEC3','VEC3','VEC2','SCALAR'])]);j['accessors'][0].update(min=[-6,0,-6],max=[6,0,6]);a=json.dumps(j).encode();a+=b' '*(-len(a)%4);blob+=b'\0'*(-len(blob)%4);Path(__file__).with_name('Courtyard.glb').write_bytes(struct.pack('<4sII',b'glTF',2,28+len(a)+len(blob))+struct.pack('<I4s',len(a),b'JSON')+a+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
