# Matter WebAssembly SDK

将 `matter.mjs`、`matter.wasm`、`wasm_exec.js` 放在同一目录。浏览器通过 HTTP(S) 提供这三个文件；Node.js 22+ 可以直接读本地文件。SDK 不需要页面、画布或渲染框架。

浏览器或浏览器模块 Worker：

```js
import { initMatter } from './matter.mjs';
const matter = await initMatter();
```

Node.js（ES 模块）：

```js
import { readFile } from 'node:fs/promises';
import { initMatter } from './matter.mjs';
const bytes = await readFile(new URL('./matter.wasm', import.meta.url));
const matter = await initMatter(bytes);
```

两种环境共用同一套接口。`sceneJSON` 是调用方提供的[场景](../README.md)，可以是 JSON 对象或字符串：

```js
try {
  const s = matter.create(sceneJSON);
  const reply = s.request({ 动作: '状态' });
  if (reply.错误) throw new Error(reply.错误);
  console.log(reply.版本, reply.时刻, reply.结果);
  const raw = s.save();
  s.close();

  const restored = matter.load(raw);
  console.log(restored.request({ 动作: '审计' }));
  restored.close();
} finally {
  matter.close();
}
```

- `create` 只建立初态和规则，不执行场景内的 `步骤`。按需逐条调用 `request`。世界时间由 `推进` 指令控制。
- `request` 同步接受命令对象或 JSON 字符串，返回 `时刻`、`版本`、`待执行` 以及可选的 `结果` 和 `错误`。无效的命令由内核返回 `错误`；`推进` 可能同时返回部分结果和错误。输入无法序列化、创建或恢复失败、使用已关闭的会话等情况会抛出 JavaScript 异常。
- `save` 返回原始 JSON 字符串。建议原样持久化并传给 `load`，避免大整数经过 JavaScript `Number` 时丢失精度。`load` 会建立独立会话，不覆盖已有世界。
- 一次 `initMatter` 可管理多个会话。`s.close()` 释放单个世界；`matter.close()` 关闭全部会话和对应的 Go 运行时。两者均可重复调用。大量同步计算建议在 Worker 内运行。

## 多镜头视野

同一会话内每个镜头使用一个固定编号（0–7，默认 0）。用 `request` 读取[增量网格](../API.md#对接渲染器)，分别维护各镜头的网格缓存。清空一个镜头不会影响其他镜头。读档后各镜头首次读取均为完整范围。

```js
const front = s.request({ 动作: '视野', 范围: [[0, 0], [1, 0]] });
const side = s.request({ 动作: '视野', 观察者: 1, 范围: [[1, 0], [2, 0]] });
s.request({ 动作: '视野', 观察者: 1, 范围: [] }); // 释放侧视图
```

多个镜头共用一个逻辑时钟。只让主循环推进一次，其他镜头读取同一时刻的结果。`motionFrame` 的二进制姿态表仍由会话共享，可以读取一次并供多个镜头绘制。

## 动态帧

仅适用于开启 `分块动力学` 的会话。`s.motionFrame()` 同步读取，`s.motionFrame(true)` 尝试推进一个逻辑时刻并读取。每次成功返回同一会话复用的**只读借用视图**，有效期到下次读取。不要修改、转移或跨帧保存其底层缓冲。需要历史数据时请复制对应数值，或按需调用 `s.save()`。

```js
let frame = s.motionFrame(true);
if (!frame) {
  // 有待传播任务，快速通道未推进；按原有协议执行一次，处理完整事件。
  const reply = s.request({ 动作: '推进', 时长: 1 });
  if (reply.错误) throw Error(reply.错误);
  for (const event of reply.结果 ?? []) console.log(event);
  frame = s.motionFrame();
}
console.log(frame.时刻, frame.版本, frame.待执行, frame.分块[0].重心);
```

`分块`、`碰撞次数`、`落地次数` 与 `运动` 查询对应；向量为 Float64Array。`byId` 用首编号查询姿态。`moved` 只表示本次快速推进是否产生了运动事件。仅有静态预设的会话请继续用 `request`。

`分块` 与 `byId` 总是呈现完整的当前状态。`awake` 是活跃块数，`byteLength` 是本次 Wasm → JS 的实际字节数，`sequence` 是本会话成功读取序号。`full` 为真表示首次读取或分块结构发生变化，须重建对应关系；否则 `changes` 只含上次读取以来被更新的块，包括最终进入休眠的块。按 `首编号` 合并，不能假设增量顺序。若消费者跳过了序号，请从 `分块` 恢复完整状态。多个会话的缓存与游标互不影响，读档后首次读取返回全表。

Wasm 复用一个同步暂存区，JS 每会话保留 32,832 B 接收区和 18,432 B 双精度向量区，后者不会随新包覆盖或 Wasm 扩容失效。不含对象、索引等开销。`matter.mjs` 与 `matter.wasm` 需成对更新。内部布局 v2 使用小端双精度：

- 头部 8 个数（时刻、版本、待执行、分块总数、碰撞次数、落地次数、是否运动、布局版本）。没有变化时只复制 64 B。播放器空闲停帧后不再轮询。
- 全表总长度为 `64 + 128 × 分块总数`，每块 16 个数（首编号、质量、原重心 XYZ、重心 XYZ、速度 XYZ、转角、角速度、转动惯量、回弹、休眠）。
- 其余为增量，总长度为 `64 + 80 × 更新数`，每块 10 个数（首编号、重心 XYZ、速度 XYZ、转角、角速度、休眠）。所有块同时移动也能省去不变的物理属性。GPU 只接收绘制所需的单精度变换。这条路径包含内存复制和显卡上传。

运行 `node --test web/motion.test.mjs` 对比两条通道的裂纹传播、姿态、时钟、版本、休眠、会话隔离与存档。

## 从源码构建

在模块根目录用 PowerShell 执行。`wasm_exec.js` 必须与编译 `.wasm` 的 Go 工具链匹配。

```powershell
$goRootPath = go env GOROOT
$goBridge = Join-Path $goRootPath 'lib/wasm/wasm_exec.js'
if (!(Test-Path -LiteralPath $goBridge)) {
    $goBridge = Join-Path $goRootPath 'misc/wasm/wasm_exec.js'
}
$previousOS, $previousArch = $env:GOOS, $env:GOARCH
try {
    $env:GOOS = 'js'
    $env:GOARCH = 'wasm'
    go build -trimpath -o web/matter.wasm ./cmd/wasm
    if ($LASTEXITCODE -ne 0) { throw 'Wasm 构建失败' }
    Copy-Item -LiteralPath $goBridge -Destination web/wasm_exec.js
} finally {
    $env:GOOS = $previousOS
    $env:GOARCH = $previousArch
}
```
