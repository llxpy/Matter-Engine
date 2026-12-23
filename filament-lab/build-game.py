from pathlib import Path
import json,sys,zipfile
root=Path(__file__).resolve().parent

def build(scene,target):
 data=json.loads(scene.read_text('utf8'))
 if data.get('version')!=2 or not data.get('nodes'):raise ValueError('需要非空的 Matter v2 工程')
 with zipfile.ZipFile(target,'x',zipfile.ZIP_DEFLATED) as z:
  for f in ('backend.mjs','filament.js','filament.wasm','studio-ibl.ktx','player-go.js','player.wasm','residency.mjs','game.mjs','Filament-LICENSE.txt','Go-LICENSE.txt'):
   z.write(root/f,f)
  for f in ('Fox-CREDITS.md','Lantern-CREDITS.md'):
   if (root/f).exists():z.write(root/f,f)
  z.write(scene,'level.json');z.writestr('start.py',(root/'serve-scene.py').read_text('utf8').replace('scene.html','index.html'))
  z.writestr('Play.cmd','@cd /d "%~dp0"\r\n@python start.py\r\n@pause\r\n')
  z.writestr('index.html','''<!doctype html><meta charset=utf-8><link rel="icon" href="data:,"><title>Matter Player</title><style>body{margin:0;background:#101619;color:#d5eaca;font:16px system-ui;display:grid;place-items:center;height:100vh}canvas{width:min(100vw,177.77vh)}footer{position:fixed;bottom:3vh;background:#102028dd;border-radius:8px;padding:12px 18px}</style><canvas id=view></canvas><footer id=status>正在加载…</footer><script src="filament.js"></script><script src="player-go.js"></script><script type=module src="game.mjs"></script>''')
if __name__=='__main__':
 if len(sys.argv)!=2:raise SystemExit('Drop a .scene.json onto Build.cmd')
 src=Path(sys.argv[1]);build(src,src.with_suffix('.player.zip'))
