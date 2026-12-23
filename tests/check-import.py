from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright

from io import BytesIO
import json
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header('X-Matter-Lab','1');super().end_headers()
s=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(Path(__file__).resolve().parents[1])));Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as w:
 b=w.chromium.launch(channel='msedge');p=b.new_page(viewport={'width':1500,'height':900});p.set_default_timeout(9500);errors=[];p.on('pageerror',lambda x:errors.append(str(x)));p.on('console',lambda x:print(x.text[:400]) if x.type=='error' else None);url=f'http://127.0.0.1:{s.server_port}/filament-lab/';p.goto(url+'import.html');p.on('dialog',lambda d:d.accept());p.set_default_timeout(60000)
 p.evaluate("""() => {
  const dt=new DataTransfer();
  for(const [name,data,type] of [['bad.glb','broken',''],['views.json',JSON.stringify({views:[1,2,3,4,5,6]}),''],['drawing.svg','<svg xmlns="http://www.w3.org/2000/svg" width="22" height="10"></svg>','image/svg+xml'],['part.obj','v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n','']])dt.items.add(new File([data],name,{type}));
  document.querySelector('#drop').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true}));
 }""")
 p.wait_for_function('document.querySelector("#progress").textContent==="已处理 4 / 4"')
 assert p.locator('#queue .fail').count()==2,p.inner_text('#queue')
 p.wait_for_function('document.querySelector("#panel img")?.naturalWidth===22')
 p.locator('#queue button').last.click()
 p.frame_locator('iframe').locator('#name').filter(has_text='part.obj.glb').wait_for()
 assert not errors,errors
 print('PASS: drop, malformed GLB and six views, SVG, OBJ preview')
 b.close()
s.shutdown()
