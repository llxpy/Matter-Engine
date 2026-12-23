启动 Start-Filament-Lab.cmd 后直接进入资产工作台。拖入自包含 GLB 2.0，点击原始对照进入此前测试页。Studio 通过同一启动器打开时显示资产工作台入口。

# Matter × Filament

Double-click `filament-lab/Start-Filament-Lab.cmd` (Python 3 required). The server listens only on loopback. Keep the terminal open during the demo; Ctrl+C stops it. The app does not fetch from the Internet.

Pause or scrub the original GLB animation to lock the pose. Toggle Matter on without stepping: the visual should match. Click the physics button to drive the GLB root from Matter's existing body 29 after fracture. Change animation clips independently. Disable Matter to restore the original transform without loading the GLB again.

This is a renderer integration experiment, not a photorealistic benchmark. The Fox is an animation fixture. The collider and fracture recipe are a separate Matter fixture, not a proxy derived from the Fox. The render loop displays browser frame interval, not GPU execution time. See the bundled attribution and license files.

## PBR reference

Open **打开 PBR 画质基准**. This uses the bundled Khronos Lantern (see Lantern-CREDITS.md), two fixed directional lights and an original procedural studio cubemap (`make-studio-ibl.py`). The camera and GLB are identical at both resolutions. The browser displays the actual backing buffer dimensions and a rolling 180-frame mean and P95. This is browser frame pacing, not GPU timings or a game-scene benchmark. `benchmark.json` records a local Edge run. The Lantern reference does not drive physics; use the Fox page for that test.
