from pathlib import Path
import math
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
 p.click('a[href="vector.html"]');p.wait_for_selector('#metrics:not(:empty)');original=p.input_value('#source')
 p.click('a[href="six.html"]');p.wait_for_selector('#stats:not(:empty)');print(p.inner_text('#stats'),p.inner_text('#note'));assert '6 / 6' in p.inner_text('#note');p.wait_for_timeout(400);p.screenshot(path='outputs/MVK-six.png',full_page=True);im=Image.open('outputs/MVK-six.png');im.thumbnail((620,450));im.save('work/sixview.png')
 for button,name in [('save','views.json'),('export','hull.glb')]:
  with p.expect_download() as dl:p.click('#'+button)
  dl.value.save_as('outputs/'+name)
 p.locator('#grids canvas').first.click(position={'x':5,'y':5});p.wait_for_selector('#export:disabled');print(p.inner_text('#note'));assert '后视' in p.inner_text('#note');p.set_input_files('#file','outputs/views.json');p.wait_for_selector('#export:enabled');assert not errors;print('PASS')
