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
 for i,name in enumerate(['Lantern','Fox']):
  p.set_input_files('#file','outputs/matter-engine/filament-lab/'+name+'.glb');p.wait_for_timeout(1200);print(p.inner_text('#stats'),p.inner_text('#error'),errors);assert p.locator('#list option').count()==i+1
 def setx(x):
  p.fill('#v0',str(x));p.press('#v0','Tab');p.wait_for_timeout(200)
 setx(-.8);print(p.inner_text('#hits'));assert '↔' in p.inner_text('#hits');p.click('#solid');assert '↔' not in p.inner_text('#hits');p.click('#undo');p.click('#undo');assert p.input_value('#v0')=='0.8'
 p.select_option('#asset',index=0);p.wait_for_timeout(500);assert 'Lantern' in p.locator('#list option').last.inner_text();p.click('#undo');p.wait_for_timeout(500);setx(1)
 with p.expect_download() as dl:p.click('#save')
 dl.value.save_as('work/test.scene.json');p.reload();p.wait_for_selector('#stats:not(:empty)');p.set_input_files('#project','work/test.scene.json');p.wait_for_selector('#list option:nth-child(2)',state='attached',timeout=30000);p.wait_for_timeout(500);print(p.inner_text('#error'),errors);assert p.input_value('#v0')=='1';assert 'Fox' in p.locator('#list option').last.inner_text();p.screenshot(path='outputs/Matter-02.png');Image.open('outputs/Matter-02.png').resize((600,360)).save('work/scene-small.png')
 data=json.load(open('work/test.scene.json',encoding='utf8'));data['nodes'][0]['asset']='missing';p.set_input_files('#project',{'name':'bad.json','mimeType':'application/json','buffer':json.dumps(data).encode()});p.wait_for_selector('#error:not(:empty)');assert p.locator('#list option').count()==2 and not errors;print('OK')
