from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
from PIL import Image,ImageStat,ImageChops
from io import BytesIO
import json
import runpy
class Mock(SimpleHTTPRequestHandler):
 def do_POST(self):
  assert self.path=='/custom/v1/chat/completions'
  if self.headers.get('Authorization')!='Bearer TEST_TOKEN':self.send_error(401);return
  data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  assert data['model']=='test' and not data['stream'] and 'glb' not in json.dumps(data).lower()
  command='[{"op":"move","target":2,"delta":[0,0.3,0]}]' if data['messages'][1]['content']=='上移' else '[{"op":"delete"}]'
  self.send_response(200);self.end_headers();self.wfile.write(json.dumps({'choices':[{'message':{'content':command}}]}).encode())
def start(handler):
 server=ThreadingHTTPServer(('127.0.0.1',0),handler);Thread(target=server.serve_forever,daemon=True).start();return server
mock=start(Mock);s=start(runpy.run_path('outputs/matter-engine/filament-lab/editor.py')['Editor'])
with sync_playwright() as w:
 b=w.chromium.launch(channel='msedge');p=b.new_page(viewport={'width':1500,'height':900});p.set_default_timeout(9500);errors=[];p.on('pageerror',lambda x:errors.append(str(x)));p.on('console',lambda x:print(x.text[:400]) if x.type=='error' else None);url=f'http://127.0.0.1:{s.server_port}/';p.goto(url+'scene.html');p.wait_for_selector('#stats:not(:empty)')
 def plan(text):
  p.fill('#prompt',text);p.click('#planBtn');p.wait_for_function('!document.querySelector("main").inert')
 def count(n):p.wait_for_function('n=>document.querySelectorAll("#list option").length===n',arg=n)
 plan('创建靛蓝色方块；向左移动0.7米；创建橙色方块；向右移动0.7米');count(0);print(p.inner_text('#preview'),p.inner_text('#error'));p.click('#commit');count(2);plan('把第1个对象向上移动0.4米；把第2个对象改成绿色');assert p.input_value('#tint')=='#f59e0b';p.wait_for_timeout(400);p.screenshot(path='work/offline.png',full_page=True);p.click('#commit');p.wait_for_function('document.querySelector("#tint").value==="#16a34a"');p.click('#undo');p.wait_for_function('document.querySelector("#tint").value==="#f59e0b"');plan('创建蓝色方块；第99个向上移动1米');count(2);assert p.is_disabled('#commit');p.click('summary');p.fill('#model','test');base=f'http://127.0.0.1:{mock.server_port}/custom/v1';p.fill('#base',base);plan('上移');assert '密钥' in p.inner_text('#error');p.fill('#key','TEST_TOKEN');plan('拒绝');assert p.is_disabled('#commit');plan('上移');assert p.is_enabled('#commit');p.fill('#base',base+'/chat/completions');assert not p.input_value('#key') and p.is_disabled('#commit');p.fill('#key','TEST_TOKEN');plan('上移');print(p.inner_text('#preview'),p.inner_text('#error'));p.screenshot(path='outputs/Matter-06B.png',full_page=True);p.click('#commit');p.wait_for_function('document.querySelector("#v1").value==="0.3"');
 with p.expect_download() as dl:p.click('#save')
 assert b'TEST_TOKEN' not in dl.value.path().read_bytes();p.click('#undo');p.click('#undo');count(0);assert not errors;print('PASS')
