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
 def count(n):
  p.wait_for_function('n=>document.querySelectorAll("#list option").length===n',arg=n);assert '500.0000' in p.inner_text('#mass')
 p.click('#block');count(1);p.fill('#force','100');p.click('#split');assert '载荷不足' in p.inner_text('#error');count(1);p.fill('#force','2500');p.click('#split');count(2)
 with p.expect_download() as dl:p.click('#save')
 dl.value.save_as('outputs/Break.scene.json');p.reload();p.wait_for_selector('#stats:not(:empty)');p.set_input_files('#project','outputs/Break.scene.json');count(2);p.wait_for_timeout(500);bnd=p.locator('#view').bounding_box();p.mouse.click(bnd['x']+bnd['width']*.474,bnd['y']+bnd['height']/2);print(p.inner_text('#residency'),errors);assert '断面' in p.inner_text('#residency');p.select_option('#axis',label='Y');p.click('#split');count(3);p.wait_for_timeout(500);p.screenshot(path='outputs/Matter-04B.png',full_page=True);Image.open('outputs/Matter-04B.png').resize((600,360)).save('work/mat-small.png');p.click('#undo');count(2);p.click('#run');p.wait_for_function('document.querySelector("#run").textContent.includes("停止")');assert not errors;print('PASS')
