from pathlib import Path
import math,struct
p=Path('outputs/matter-engine/filament-lab/studio-ibl.ktx')
def packed_float(vals):
 def channel(v,bits):
  e=math.floor(math.log2(v));m=round((v/2**e-1)*2**bits)
  if m==2**bits:e+=1;m=0
  return ((e+15)<<bits)|m
 r,g,b=(channel(v,n) for v,n in zip(vals,(6,6,5)))
 return r|(g<<11)|(b<<22)
meta=b'sh\0'+b'0.54 0.54 0.54\n'+b'0 0 0\n'*8+b'\0';kv=struct.pack('<I',len(meta))+meta+b'\0'*((-len(meta))%4)
size=128;levels=5
out=bytearray(b'\xabKTX 11\xbb\r\n\x1a\n'+struct.pack('<13I',0x04030201,0x8c3a,1,0x1907,0x8c3a,0x8c3a,size,size,0,0,6,levels,len(kv))+kv)
for level in range(levels):
 n=size>>level;out+=struct.pack('<I',n*n*4)
 for f in range(6):
  for j in range(n):
   v=(j+.5)*2/n-1
   for i in range(n):
    u=(i+.5)*2/n-1;x,y,z=[(1,-v,-u),(-1,-v,u),(u,1,v),(u,-1,-v),(u,-v,1),(-u,-v,-1)][f];d=math.sqrt(x*x+y*y+z*z);x/=d;y/=d;z/=d
    k=.12+.24*level;a=math.exp(-((x+.61)**2+(y-.56)**2+(z-.56)**2)/k)/(1+.24*level);b=math.exp(-((x-.67)**2+(y-.46)**2+(z+.58)**2)/k)/(1+.24*level)
    out+=struct.pack('<I',packed_float([.10+2.5*a+.65*b,.115+2.1*a+.87*b,.14+1.70*a+1.23*b]))
p.write_bytes(out)
