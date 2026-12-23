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
 data=json.load(open('outputs/Example.scene.json',encoding='utf8'));data['nodes'][0]['xyz'][0]=-4.5
 p.set_input_files('#project',{'name':'far.json','mimeType':'application/json','buffer':json.dumps(data).encode()});p.wait_for_selector('#list option:nth-child(2)',state='attached',timeout=30000);p.click('#run')
 def wait(text):
  p.wait_for_function("v=>document.querySelector('#residency').textContent.includes(v)",arg=text,timeout=15000);print(p.inner_text('#residency'),p.inner_text('#error'),errors)
 wait('1/2');p.keyboard.down('a');p.wait_for_function("document.querySelector('#hits').textContent.includes('阻挡')",timeout=15000);p.keyboard.up('a');print(p.input_value('#v0'));assert abs(float(p.input_value('#v0'))+3.9635)<.001
 p.hover('#view');p.mouse.wheel(0,1100);wait('2/2');p.wait_for_timeout(500);p.screenshot(path='outputs/Matter-03C.png');Image.open('outputs/Matter-03C.png').resize((600,360)).save('work/res-small.png');p.mouse.wheel(0,-1100);wait('1/2');p.click('#run');p.wait_for_function("document.querySelector('#v0').value==='1'");assert not errors and not p.inner_text('#error');print('PASS')
