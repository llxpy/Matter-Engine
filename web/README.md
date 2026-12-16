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
