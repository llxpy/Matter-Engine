# Matter · 六阶段交付台账

执行顺序：每一阶段以运行包、截图或录屏、实测结果和已知缺口交付。通过本阶段技术验收后进入下一阶段；画质偏好以用户反馈为准。保留前一版对照。禁止将演示脚本或单资产性能当成通用引擎结果。

|阶段|交付顺序|通过条件|进度|
|---|---|---|---|
|1 渲染|1A 独立 Filament 接口、本地 GLB、材质/动画、镜头与画质开关；1B Studio 入口、资源生命周期、统一灯光和影子、固定机位对照|两种外部资产，错误导入可恢复；固定机位与参考截图差异可量化，记录 1080p/720p 帧间隔|1A 与 1B 基础验收通过；Studio 入口为独立工作台，场景绑定进入第二阶段|
|2 对象|资产 ID 与节点映射、组件和碰撞、场景序列化、撤销|不同资产不改代码即可放置、绑定、保存、重开；取消固定分块编号|2A 场景工作台已验证；2C 通用对象路径通过：Go/Wasm Player 按 UUID 驱动，无固定分块编号||
|3 调度|变化提取、按需加载、网格共享、休眠和资源预算|一万静态实例中改动一项，记录重建次数、传输量、内存和帧时间；离屏仍保留物理|3C 分路径基础验收通过：静态共享批次 + GLB 运行时调度及离屏碰撞|
|4 物质|密度、受力、支撑、局部断裂、持久化|撤除支撑后重算受影响对象，断面可交互，质量守恒且重开一致|4B 均质块路径通过；任意网格断裂不支持|
|5 Studio|层级、检查器、资产和材质编辑、运行调试、独立打包|从空工程构建两个不同关卡并脱离编辑器运行|5B 基础验收通过：编辑层级、均质块改色、双关卡独立运行|
|6 AI|自然语言到结构化编辑命令、预览、确认、回滚|复用手工编辑接口完成场景创建与局部修改，错误指令不破坏原工程|6B 可配置兼容 API，回环联调通过，外部模型未实测|

阶段 1：Edge / Intel UHD，固定镜头 960×540 截图 RGB 平均绝对差 0，1080p 和 720p 各 180 帧平均间隔 18.2 / 16.7 ms。仅验证路灯、狐狸及损坏文件回退。没有独立验证每个后处理选项的视觉贡献。

2A：scene.html，Edge 双 GLB 导入、绑定切换、XYZ、缩放、AABB 相交开关、撤销、内嵌资产工程重开及无效引用回退。测试脚本 tests/check-scene.py 从工作区执行。尚未接入原生物理响应；资产按最长边归一化，非 CAD 实际尺寸。

2B：scenecheck.exe Example.scene.json 按 UUID 查询模型和 AABB 接触。旧 2A 工程请在新版编辑器重存以补齐 half。tests/check-bindings.py 接在 check-scene.py 后运行：乱序、重叠、关闭碰撞、缺失引用均通过。尚未接入旧 Player 地格物理循环。

2C：cmd/player 的 js/wasm 目标使用 engine.ObjectScene.Move，原 Windows 启动器仍用于旧 HTML。Start-Scene.cmd → 打开 Example.scene.json → 运行所选 → WASD、Q/E。Edge tests/check-player.py：X 从 1 移至 -0.2635 阻挡，停止复位至 1，关碰撞可穿行。仅单运动对象对静态盒，未做重力、三角面和动态物体互推。第三阶段需消除启动时全量 GLB 编解码及逐对象扫描。

3A：Player 启动只传节点和绑定 ID，不再传 GLB。首次移动或切换主角重建静态索引。TestMotionIndex：100×100、间距 3、边长 1，5050 沿 X 移动 4 时检查 2 个候选；后续 100 次与全扫描一致。Edge check-player.py 通过。仅物理查询，单次计时低于时钟分辨率，不报告加速比。未测一万渲染实例、显存、帧时间。

3B：Start-Scene.cmd → 实例测试。Edge Intel UHD 1080p，10000 个共用 12 三角形立方体，WebGL2 每帧一次实例绘制；tests/check-batch.py 拦截调用，两轮初始共 3 次 bufferData、160720 B，移动及复位各 16 B bufferSubData，无缓冲重建。120 帧 rAF 平均 16.81 ms、P95 16.80 ms。仅缓冲申请量，不含驱动/帧缓冲；非 GPU 耗时。Filament 仅增加变换缓存，check-player.py 通过。

3C：Start-Scene.cmd → 打开 Offscreen.scene.json → 运行所选 → 按 A 至阻挡 → 滚轮拉远。Edge tests/check-residency.py：运行驻留 1/2 → 2/2 → 1/2，物理始终 2，X=-3.9635，停止复位。独立调度测试 10000 可见候选选中 128（含主角）。限制：编辑模式仍全量载入；运行按对象数限额，非显存硬限制，超额可见物体暂不显示；GLB 原始字节保留内存。3B 共享批次性能不可外推至 Filament 多 GLB。

4A：打开 Support.scene.json，点击落地堆叠，选中首项路灯并删除。Go TestDropObjects 验证多支点及远处对象，Edge check-support.py 验证两层下降 0.8、撤销和重开。仅编辑器删除触发，按轴对齐盒瞬时结算，未处理运行时动态重力、精确表面或质量转移。

4B：打开 Break.scene.json，点橙色断面后选 Y 切分。tests/check-material.py 验证低载荷拒绝、保存重开、断面拾取、再断裂、总质量 500 kg、撤销与启动。均质块按 1 场景单位 = 1 m、固定强度 1000 Pa、截面积阈值和轴向中分，碎块分开展示；并非任意 GLB 的应力求解。

5A：拖放保存的非空工程到 Build.cmd，将生成同目录 .player.zip（同名不覆盖）。解压运行 Play.cmd，需要 Python 3 和 WebGL2。tests/check-build.py 从空场景生成两个独立包，解压后 Edge 验证移动。固定镜头，控制最后一个对象。

5B：Hierarchy.scene.json。tests/check-tree.py 验证复制、改色、父子联动、拒绝循环、重开与运行。父级仅在编辑时传播位移和比例，运行时为独立碰撞体；改色限均质块。

6A：打开场景输入「创建靛蓝色方块；向左移动0.7米；创建橙色方块；向右移动0.7米」，预览后确认。局部编辑「把第1个对象向上移动0.4米；把第2个对象改成绿色」。tests/check-commands.py 覆盖预览不落地、整批撤销、目标缺失和模拟模型响应拒绝。模型名留空走本地规则；填写时只传指令与固定格式说明到 127.0.0.1:11434/v1/chat/completions，需兼容本机服务和跨域许可。未验证真实模型推理。

6B：解压后运行 Start-Scene.cmd，在画布下展开 OpenAI 兼容 API，填服务商给出的 Base URL（含版本前缀或完整 /chat/completions）、模型 ID 和可选 API Key。远端仅 HTTPS；HTTP 仅本机。只向服务传当前文字及固定指令说明；密钥不存工程。模型名留空走离线规则。tests/check-commands.py 使用本机 HTTP 模拟服务验证 401、鉴权、两种路径、非法操作拒绝、预览确认撤销和导出不含密钥。

6C：tests/play-gate.py 使用本机模拟回复及 Edge 键鼠操作，创建 14 个长方体、改色撤销、重开、运行、导出及穿门。Gate.scene.json 保存所选主角；旧工程回退末项。开场零穿插，编辑器 Z=0.6350 阻挡，独立包显示 0.64，绕开后抵达 -1.30。未验证真实模型或通关规则。

MVK 02：Start-Vector.cmd → 载入示例。仅毫米制 ASCII DXF 单一闭合正交 LWPOLYLINE、Y 轴右侧、等径通孔。正反向测试一致，开口拒绝。


## Import 01 · 本地统一导入
Windows 安装 Python 3 后运行 Start-Import.cmd，浏览器开启硬件加速。拖入多个文件，逐项处理，单文件上限 128 MiB。选中模型可下载 GLB 或送入场景，切换前保存工作。
Edge 实测 STP（166 网格、3 材质，场景中 1 对象绑定 1 资产）、OBJ、STL、GLB、MVK、DXF 半剖面、六视图 JSON、场景 JSON；tests/check-import.py 用 Python Playwright + Edge 回归拖放、错误隔离、SVG 和 OBJ。
STEP 导入为三角网格，无参数特征树。IGES、BREP 和 FBX 已接转换器，待实件验证。DXF 限单条封闭正交 LWPOLYLINE 旋转半剖面。图片和 PDF 仅预览，六视图需要六组 16×16 轮廓。DWG、PRT、SLDPRT 尚未接入。

## Import 02 · CAD 元数据
GLB extras.matterCAD v1: groups 按 parent 索引保存解析器返回的层级；parts 的 mesh 指向 GLB 网格，group 指向 groups，min/max 是毫米轴对齐网格包围盒。ranges 每项为 [源面序号（-1 为无归属）,材质序号,该材质图元内三角形起点,数量]。不含原始文件、精确曲面和建模历史。Edge 实测工位桌导出、清空、重新导入与筛选，166 网格，10052 面记录，2 层级节点，逐图元检查三角形覆盖。
