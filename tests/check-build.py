from pathlib import Path
import tempfile,zipfile,runpy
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
 b=w.chromium.launch(channel='msedge');p=b.new_page(viewport={'width':1500,'height':900});p.set_default_timeout(9500);errors=[];p.on('pageerror',lambda x:errors.append(str(x)));p.on('console',lambda x:print(x.text[:400]) if x.type=='error' else None);url=f'http://127.0.0.1:{s.server_port}/filament-lab/';p.goto(url+'scene.html');p.wait_for_selector('#stats:not(:empty)')
 build=runpy.run_path('outputs/matter-engine/filament-lab/build-game.py')['build']
 for k in ['Block','Fox']:
  if k=='Block':p.click('#block')
  else:p.set_input_files('#file','outputs/matter-engine/filament-lab/Fox.glb')
  p.wait_for_selector('#list option',state='attached');
  with p.expect_download() as dl:p.click('#save')
  with tempfile.TemporaryDirectory() as t:
   src=Path(t)/'scene.json';dl.value.save_as(src);out=Path('outputs')/(k+'-05A.zip');tmp=Path(t)/'build.zip';build(src,tmp);out.write_bytes(tmp.read_bytes());folder=Path(t)/'standalone'
   with zipfile.ZipFile(out) as z:z.extractall(folder)
   server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(folder)));Thread(target=server.serve_forever,daemon=True).start();p.goto(f'http://127.0.0.1:{server.server_port}/index.html');p.wait_for_function('document.querySelector("footer").textContent.includes("WASD")',timeout=30000);before=p.inner_text('footer');p.keyboard.down('d');p.wait_for_timeout(400);p.keyboard.up('d');after=p.inner_text('footer');print(k,before,after);assert before!=after and not errors;p.screenshot(path='outputs/'+k+'-05A.png');p.goto(url+'scene.html');p.wait_for_selector('#stats:not(:empty)');server.shutdown()
