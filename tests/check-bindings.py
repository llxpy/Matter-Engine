from pathlib import Path
import subprocess,json,tempfile
p=json.loads(Path('work/test.scene.json').read_text('utf8'))
def check():
 with tempfile.TemporaryDirectory() as d:
  f=Path(d)/'objects.json';f.write_text(json.dumps(p),'utf8');return json.loads(subprocess.check_output(['outputs/matter-engine/scenecheck.exe',f]))
a,b=p['nodes'];print(a['half'],b['half']);initial=check();assert not initial[a['id']]['contacts'];p['nodes'].reverse();p['assets'].reverse();assert check()==initial
b['xyz']=a['xyz'];assert check()[a['id']]['contacts']==[b['id']];b['solid']=False;assert not check()[a['id']]['contacts'];b['asset']='missing'
try:check()
except subprocess.CalledProcessError:print('PASS: reorder, overlap, disable, missing asset')
else:raise AssertionError()
