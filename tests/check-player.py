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
 p.set_input_files('#project','outputs/Example.scene.json');p.wait_for_selector('#list option:nth-child(2)',state='attached',timeout=30000);p.click('#run');p.wait_for_timeout(900);print(errors,p.inner_text('#error'));p.keyboard.down('a');p.wait_for_timeout(2200);print(p.inner_text('#hits'),p.input_value('#v0'),errors);p.keyboard.up('a');assert abs(float(p.input_value('#v0'))+.263)<.005;p.screenshot(path='outputs/Matter-02C.png');Image.open('outputs/Matter-02C.png').resize((600,360)).save('work/player-small.png');p.click('#run');assert float(p.input_value('#v0'))==1;p.click('#solid');p.click('#run');p.keyboard.down('a');p.wait_for_timeout(1900);p.keyboard.up('a');assert float(p.input_value('#v0'))<-.4 and not errors;print('PASS')
