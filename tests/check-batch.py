from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
from PIL import Image,ImageStat,ImageChops
from io import BytesIO
import json
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header('X-Matter-Lab','1');super().end_headers()
s=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory='outputs/matter-engine'));Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as w:
 b=w.chromium.launch(channel='msedge');p=b.new_page(viewport={'width':1500,'height':900});p.set_default_timeout(9500);errors=[];p.on('pageerror',lambda x:errors.append(str(x)));p.on('console',lambda x:print(x.text[:400]) if x.type=='error' else None);url=f'http://127.0.0.1:{s.server_port}/filament-lab/';p.add_init_script("""window.counts=[0,0,0,0];const proto=WebGL2RenderingContext.prototype;for(const [i,k] of ['bufferData','bufferSubData','drawElementsInstanced'].entries()){const orig=proto[k];proto[k]=function(...a){if(i===0){counts[0]++;counts[1]+=a[1].byteLength}else if(i===1){counts[2]+=a[4]*a[2].BYTES_PER_ELEMENT}else counts[3]+=a[4];return orig.apply(this,a)}}""");p.goto(url+'batch.html');p.wait_for_selector('#again:enabled',timeout=45000);print(p.inner_text('#result'),p.inner_text('#gpu'),errors);c=p.evaluate('counts');print(c);assert c==[3,160720,16,1360000] and not errors;p.screenshot(path='outputs/Matter-03B.png');Image.open('outputs/Matter-03B.png').resize((600,360)).save('work/batch-small.png');p.click('#again');p.wait_for_selector('#again:enabled',timeout=45000);assert p.evaluate('counts')==[3,160720,32,2720000]
