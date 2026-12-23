from pathlib import Path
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
 data=json.load(open('outputs/Example.scene.json',encoding='utf8'));a,b=data['nodes'];a.update(xyz=[0,-.6,0],scale=.4);b.update(xyz=[0,.7,0],scale=.55);data['nodes'].append(dict(b,id='upper',xyz=[0,1.1,0]));Path('outputs/Support.scene.json').write_text(json.dumps(data),'utf8')
 def load(f):
  p.set_input_files('#project',f);p.wait_for_selector('#list option:nth-child(3)',state='attached',timeout=30000)
 load('outputs/Support.scene.json');p.click('#settle');p.wait_for_selector('#residency:not(:empty)');before=float(p.input_value('#v1'));p.wait_for_timeout(400);p.screenshot(path='outputs/Matter-04A-before.png');p.select_option('#list',index=0);p.click('#remove');p.wait_for_selector('#residency:not(:empty)');print(p.inner_text('#residency'),errors);after=float(p.input_value('#v1'));assert abs(before-after-.8)<.00001;p.wait_for_timeout(400);p.screenshot(path='outputs/Matter-04A-after.png')
 with p.expect_download() as dl:p.click('#save')
 dl.value.save_as('work/drop.json');p.click('#undo');p.wait_for_selector('#list option:nth-child(3)',state='attached');p.select_option('#list',index=2);assert float(p.input_value('#v1'))==before;p.set_input_files('#project','work/drop.json');p.wait_for_function('document.querySelectorAll("#list option").length===2');assert float(p.input_value('#v1'))==after and not errors;print('PASS',before,after)
 im=Image.new('RGB',(900,270));
 for i,k in enumerate(['before','after']):im.paste(Image.open('outputs/Matter-04A-'+k+'.png').resize((450,270)),(450*i,0))
 im.save('outputs/Support-preview.png')
