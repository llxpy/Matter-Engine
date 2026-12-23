"""Exercise an empty project, editable events, save/reopen and two complete playthroughs."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
from tempfile import TemporaryDirectory
import argparse
parser = argparse.ArgumentParser(description='Create a two-level game through the editor and play it offline.')
parser.add_argument('--out', type=Path, help='Keep example project, player and screenshots in this directory')
args = parser.parse_args()
scratch = TemporaryDirectory()
out = (args.out or Path(scratch.name)).resolve()
out.mkdir(exist_ok=True, parents=True)
root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge', headless=True)
    p = b.new_page(viewport={'width': 1440, 'height': 900}, offline=True)
    p.set_default_timeout(10000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: print(m.type, m.text[:200]) if m.type == 'error' else None)

    def prop(k, v):
        f = p.locator('[data-prop="' + k + '"]')
        f.fill(str(v))
        f.press('Tab')

    def add(i, x):
        p.locator(f'[data-asset="{i}"]').click()
        prop('位置0', x)
        prop('位置2', 0)

    def current():
        return json.loads(p.evaluate('localStorage.getItem("matter.studio.project.v1")'))

    def active():
        j = current()
        return next((s for s in j['场景'] if s['名称'] == j['当前']))

    def move(check):
        p.keyboard.down('d')
        p.wait_for_function(check, timeout=12000)
        p.keyboard.up('d')

    def flow():
        move('()=>document.querySelector("#hud strong")?.textContent==="北站"')
        p.wait_for_timeout(200)
        move('()=>document.querySelector("#result")?.textContent.includes("任务完成")')
        print('completed', p.inner_text('#hud'))
    try:
        p.goto((root / 'Matter Studio.html').as_uri())
        p.wait_for_selector('[data-asset="0"]')
        p.screenshot(path=out / 'maker-main.png')
        p.click('#play')
        p.wait_for_selector('#lives')
        p.click('#pause')
        p.click('#step')
        p.click('#play')
        p.click('#new')
        p.fill('#projectName', '轨道接力')
        p.click('[data-project="blank"]')
        p.click('#play')
        assert '玩家' in p.inner_text('#notice')
        p.click('[data-scene="add"]')
        prop('关卡名', '北站')
        add(0, -4)
        add(6, -2)
        add(7, 0)
        add(2, 4)
        assert len(active()['对象']) == 4, active()['对象']
        p.click('[data-level="0"]')
        prop('关卡名', '南站')
        add(0, -4)
        add(1, -1)
        p.click('[data-action="prefab"]')
        p.click('[data-category="全部"]')
        add(2, 4)
        prop('数值', 1)
        p.select_option('[data-prop="目标"]', '北站')
        p.click('#copyObject')
        assert len(active()['对象']) == 4
        p.click('#undo')
        assert len(active()['对象']) == 3
        p.click('#redo')
        p.click('#removeObject')
        assert len(active()['对象']) == 3
        p.click('[data-asset="3"]')
        p.click('#rotate')
        assert active()['对象'][-1]['旋转'] == 1
        p.click('#removeObject')
        add(3, 1)
        p.click('[data-tab="events"]')
        p.click('#newEvent')
        p.select_option('[data-event="当"]', '得分达到')
        p.select_option('[data-event="执行"]', '移除对象')
        p.select_option('[data-event="参数"]', '货箱')
        prop('名称', '路障')
        assert active()['事件'][0]['参数'] == '路障'
        p.click('#removeObject')
        assert '事件 1' in p.inner_text('#notice') and len(active()['对象']) == 4
        p.click('#newEvent')
        p.select_option('[data-row="1"] [data-event="当"]', '接触')
        p.select_option('[data-row="1"] [data-event="条件"]', '能量芯')
        p.click('[data-row="1"] [data-do="up"]')
        assert active()['事件'][0]['当'] == '接触'
        p.click('[data-row="0"] [data-do="down"]')
        p.click('[data-row="1"] [data-do="delete"]')
        assert len(active()['事件']) == 1
        p.wait_for_function('()=>!document.getElementById("notice").textContent')
        p.screenshot(path=out / 'Events.png')
        p.click('#projectSettings')
        prop('任务说明', '取得能量芯，前往北站')
        p.click('[data-level="1"]')
        prop('任务说明', '踩下蓝色踏板，穿过闸门')
        p.click('[data-level="0"]')
        with p.expect_download() as dl:
            p.click('#save')
        path = out / 'Station-Relay.matter.json'
        dl.value.save_as(path)
        before = json.loads(path.read_text('utf8'))
        assert before == current()
        p.click('#new')
        p.click('[data-project="blank"]')
        p.set_input_files('#file', path)
        p.wait_for_function('()=>document.querySelector("#name").value==="轨道接力"')
        assert current() == before
        p.click('#play')
        p.wait_for_selector('#lives')
        flow()
        p.click('#play')
        assert current() == before
        with p.expect_download() as dl:
            p.click('#export')
        html = out / 'Station-Relay.html'
        dl.value.save_as(html)
        p.goto(html.as_uri())
        exported = p.eval_on_selector('#world', 'el => JSON.parse(el.textContent)')
        assert exported['场景'] == before['场景'] and not exported['预制体'] and before['预制体']
        p.wait_for_selector('#lives')
        flow()
        p.click('#restart')
        assert '任务完成' not in p.inner_text('#hud')
        assert not errors, errors
        print('PASS: project -> two levels -> editor -> offline game')
    except:
        print('errors', errors, 'body', p.locator('body').inner_text()[:650])
        p.screenshot(path=out / 'maker-error.png')
        raise
    finally:
        b.close()
