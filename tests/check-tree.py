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
 def field(k,x):
  p.fill('#'+k,str(x));p.press('#'+k,'Tab');p.wait_for_timeout(600);print(k,p.input_value('#'+k),p.inner_text('#error'))
 p.click('#block');p.click('#copy');p.wait_for_selector('#list option:nth-child(2)',state='attached');field('v0',1.2);p.select_option('#parent',index=1);p.locator('#tint').evaluate("e=>{e.value='#ef9837';e.dispatchEvent(new Event('change'))}");p.wait_for_timeout(400);p.select_option('#list',index=0);p.select_option('#parent',index=1);print(p.inner_text('#error'));assert '循环' in p.inner_text('#error');field('v0',-.6);p.select_option('#list',index=1);print(p.input_value('#v0'));assert abs(float(p.input_value('#v0'))-.6)<.001
 with p.expect_download() as dl:p.click('#save')
 dl.value.save_as('outputs/Hierarchy.scene.json');p.reload();p.wait_for_selector('#stats:not(:empty)');p.set_input_files('#project','outputs/Hierarchy.scene.json');p.wait_for_selector('#list option:nth-child(2)',state='attached');assert p.input_value('#parent') and p.input_value('#tint')=='#ef9837';p.wait_for_timeout(400);p.screenshot(path='outputs/Matter-05B.png',full_page=True);p.click('#run');p.wait_for_function('document.querySelector("#run").textContent.includes("停止")');assert not errors;print('PASS')
