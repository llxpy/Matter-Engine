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
 def check(d):
  m=p.inner_text('#metrics');print(m);assert f'{math.pi*((60**2-(d/2)**2)*24+(38**2-(d/2)**2)*34)*7850/1e9:.4f}' in m
  p.wait_for_timeout(400);p.screenshot(path=f'outputs/MVK-{d}.png');im=Image.open(f'outputs/MVK-{d}.png');im.thumbnail((640,450));im.save(f'work/mvk{d}.png')
 check(40)
 for d in (90,60):
  p.fill('#source',original.replace('40',str(d)));p.click('#build');p.wait_for_selector('#build:enabled');
  if d==90:assert p.is_disabled('#export') and '孔径' in p.inner_text('#error')
 check(60)
 for button,ext in [('save','mvk'),('export','glb')]:
  with p.expect_download() as dl:p.click('#'+button)
  dl.value.save_as('outputs/Spool.'+ext)
 p.reload();p.wait_for_selector('#metrics:not(:empty)');p.set_input_files('#file','outputs/Spool.mvk');p.wait_for_function('document.querySelector("#metrics").innerText.includes("孔径 60")');p.mouse.move(450,350);p.mouse.down();p.mouse.move(500,393,steps=6);p.mouse.up();p.mouse.wheel(0,-120);p.wait_for_timeout(300);p.click('a[href="scene.html"]');p.wait_for_selector('#stats:not(:empty)');p.set_input_files('#file','outputs/Spool.glb');p.wait_for_selector('#list option',state='attached');print(p.inner_text('#stats'),errors);assert not errors
