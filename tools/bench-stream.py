"""Run the same WebGL2 workload in one or more offline Matter exports.

Usage: python tools/bench-stream.py before.html after.html
Requires Python Playwright and Microsoft Edge. Use an unmodified export of the
分块动力学 preset for each input. The benchmark never modifies those files.
"""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


MEASURE = r'''async () => {
  const {engine,view,scene,physicalScene,footprint} = window.bench;
  const gl = view.gl;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const stats = values => {
    values.sort((a,b) => a-b);
    return {median: +values[30].toFixed(3), p95: +values[56].toFixed(3),
      mean: +(values.reduce((a,b)=>a+b)/values.length).toFixed(4)};
  };
  const results = [];
  for (const active of [1,2,32,256]) {
    const sc = structuredClone(scene);
    const all = sc.模型[0].地格 = Array.from({length:256},(_,i)=>({
      位置:[(i%16)*4,Math.floor(i/16)*4], 各层:[{材料:'陶板',数量:4}]
    }));
    const s = engine.create(physicalScene(sc));
    const q = c => {
      const reply = s.request(c);
      if(reply.错误) throw Error(reply.错误);
      return reply.结果;
    };
    view.mesh(q({动作:'局部网格',范围:footprint(sc)}),sc);
    view.setMotion(s.motionFrame());
    view.fit(null,true);
    view.draw();
    for(let i=0; i<active; i++) {
      const slot = active===2 ? i*255 : active===32 ? Math.floor(i/4)*36+i%4 : i;
      q({动作:'推动',位置:all[slot].位置,冲量:[40,0,0]});
    }
    const exchange=[],submit=[];
    const upload=gl.bufferSubData.bind(gl),draw=gl.drawElements.bind(gl);
    let calls=0, bytes=0, draws=0, geometry=0, copied=0;
    gl.bufferSubData=(...args)=>{
      if(args[0]===gl.UNIFORM_BUFFER){calls++;bytes+=args[4]*4;}
      if(args[0]===gl.ARRAY_BUFFER && gl.getParameter(gl.ARRAY_BUFFER_BINDING)===view.vbo) geometry++;
      return upload(...args);
    };
    gl.drawElements=(...args)=>{draws++;return draw(...args)};
    for(let i=0; i<72; i++) {
      await frame();
      if(i===12) calls=bytes=draws=geometry=copied=0;
      const t=performance.now();
      const state=s.motionFrame(true);
      view.setMotion(state);
      const t1=performance.now();
      view.draw();
      const t2=performance.now();
      if(i>=12) {exchange.push(t1-t);submit.push(t2-t1);}
      copied+=window.copied;
      if(state.分块.filter(p=>!p.休眠).length!==active || state.碰撞次数) throw Error('workload changed');
    }
    gl.drawElements=draw;
    gl.bufferSubData=upload;
    // Test-only readback outside the measured interval. The engine itself
    // never waits for or reads the GPU table.
    const gpu = new Float32Array(256*8);
    gl.bindBuffer(gl.UNIFORM_BUFFER,view.poseLease.value);
    gl.getBufferSubData(gl.UNIFORM_BUFFER,0,gpu);
    for(const [i,p] of q({动作:'运动'}).分块.entries()) {
      const want=[...p.原重心,Math.cos(p.转角),...p.重心,Math.sin(p.转角)];
      if(want.some((v,j)=>Math.fround(v)!==gpu[i*8+j])) throw Error('pose mismatch '+i);
    }
    if(geometry || draws!==120 || gl.getError()) throw Error('unexpected GL workload');
    results.push({active,exchangeMs:stats(exchange),submitMs:stats(submit),
      packetBytes:copied/60,poseBytes:bytes/60,poseUploads:calls/60,indexedDraws:draws/60,geometry});
    s.close();
  }
  return results;
}'''


def measure(browser, path):
    source = path.read_text('utf8')
    key = 'runner = new GameRun(scene, request, refresh, readFrame);'
    size = 'return size ? arena.read(size) : null;'
    if key not in source or size not in source:
        raise ValueError('Expected a Matter dynamics export with motionFrame()')
    source = source.replace(key, key + 'window.bench={engine,view,scene,physicalScene,footprint};', 1)
    source = source.replace(size, 'window.copied=size;' + size, 1)
    page = browser.new_page(viewport={'width':1440, 'height':900}, offline=True)
    try:
        page.set_content(source)
        page.wait_for_selector('#pulse', timeout=10000)
        return {'export':path.name, 'gpu':page.locator('#stage').get_attribute('data-gpu'),
                'results':page.evaluate(MEASURE)}
    finally:
        page.close()


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', headless=True)
        report = {'browser':edge.version, 'viewport':[1440,900], 'warmup':12, 'samples':60,
                  'workload':'256 separated fragments; 2 = first and last, 32 = eight groups of four. No contacts. Per-tick CPU time for physics + pose exchange and CPU submission, not GPU time or FPS. Packet and pose bytes exclude initial setup.',
                  'runs':[measure(edge, Path(arg)) for arg in sys.argv[1:]]}
        edge.close()
        print(json.dumps(report, indent=2))
