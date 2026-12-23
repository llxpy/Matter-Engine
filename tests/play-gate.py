from pathlib import Path
import runpy,json,tempfile,zipfile
from threading import Thread
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from playwright.sync_api import sync_playwright
from PIL import Image
root=Path('outputs/matter-engine/filament-lab')
plans={}
def box(size,at,color):return dict(op='box',size=size,at=at,color='#'+color)
plans['搭建一座有两道窄门的试验场。橙色方块放在近端，门柱用蓝灰色，顶梁做成黄色。']=parts=[box([.28,.28,.28],[.62,-.54,1.05],'ff641b'),box([3.5,.12,3.4],[0,-.75,0],'49616b')]
for z in [.32,-.88]:
 for sign in [-1,1]:
  parts.extend([box([.32,1.035,.28],[.61*sign,.0325,z],'37607a'),box([.4,.19,.35],[.61*sign,-.58,z],'192b40')])
 parts.extend([box([1.55,.16,.31],[0,.63,z],'ffb52e'),box([.72,.048,.03],[0,.63,z+.17],'181d24')])
plans['把第一个门的横梁改成青绿色。']=[dict(op='paint',target=7,color='#16d4ac')]
class Mock(SimpleHTTPRequestHandler):
 def do_POST(self):
  req=json.loads(self.rfile.read(int(self.headers['Content-Length'])));assert req['model']=='matter-sim' and self.path=='/v1/chat/completions';reply=plans[req['messages'][-1]['content']];self.send_response(200);self.end_headers();self.wfile.write(json.dumps({'choices':[{'message':{'content':json.dumps(reply)}}]}).encode())
def serve(handler):
 s=ThreadingHTTPServer(('127.0.0.1',0),handler);Thread(target=s.serve_forever,daemon=True).start();return f'http://127.0.0.1:{s.server_port}/'
with sync_playwright() as w,tempfile.TemporaryDirectory() as tmp:
 b=w.chromium.launch(channel='msedge');p=b.new_page(viewport={'width':1500,'height':950});p.set_default_timeout(16000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto(serve(runpy.run_path(str(root/'editor.py'))['Editor'])+'scene.html');p.wait_for_selector('#stats:not(:empty)');p.click('summary');p.fill('#base',serve(Mock)+'v1');p.fill('#model','matter-sim');p.click('summary')
 def click(id):
  p.click('#'+id);p.wait_for_function('!document.querySelector("main").inert');assert not p.inner_text('#error'),p.inner_text('#error')
 def plan(i):
  p.fill('#prompt',list(plans)[i]);click('planBtn');assert p.is_enabled('#commit');click('commit')
 def shot(name):
  p.wait_for_timeout(400);p.screenshot(path='outputs/'+name+'.png',full_page=True);im=Image.open('outputs/'+name+'.png');im.thumbnail((640,500));im.save('work/'+name+'.png')
 plan(0);plan(1);click('undo');plan(1);p.select_option('#list',index=0);assert '无包围盒相交' in p.inner_text('#hits'),p.inner_text('#hits');click('fit');shot('Gate-editor')
 with p.expect_download() as dl:click('save')
 src=Path('outputs/Gate.scene.json');dl.value.save_as(src);p.reload();p.wait_for_selector('#stats:not(:empty)');p.set_input_files('#project',str(src));p.wait_for_selector('#list option:nth-child(14)',state='attached');assert p.input_value('#tint')=='#ff641b';click('run');p.keyboard.down('w');p.wait_for_function('document.querySelector("#hits").textContent.includes("阻挡")');p.keyboard.up('w');print('editor',p.input_value('#v2'));click('run');assert p.input_value('#v2')=='1.05'
 z=Path(tmp)/'gate.zip';runpy.run_path(str(root/'build-game.py'))['build'](src,z);folder=Path(tmp)/'game';zipfile.ZipFile(z).extractall(folder);p.goto(serve(partial(SimpleHTTPRequestHandler,directory=str(folder)))+'index.html');p.wait_for_function('document.querySelector("footer").textContent.includes("WASD")');shot('Gate-start');p.keyboard.down('w');p.wait_for_function('document.querySelector("footer").textContent.includes("阻挡")');print('player',p.inner_text('footer'));p.keyboard.up('w')
 def move(k,i,val):
  p.keyboard.down(k);p.wait_for_function('([i,x])=>Number(document.querySelector("footer").textContent.split("|").pop().split("/")[i])<x',arg=[i,val]);p.keyboard.up(k)
 move('a',0,.04);move('w',2,-1.27);print('finish',p.inner_text('footer'),errors);assert not errors;p.mouse.move(800,430);p.mouse.down();p.mouse.move(852,515,steps=8);p.mouse.up();p.mouse.wheel(0,-100);shot('Gate-end');p.keyboard.press('r');p.wait_for_function('document.querySelector("footer").textContent.includes("1.05")');Path('outputs/Gate-Player.zip').write_bytes(z.read_bytes());print('PASS')
