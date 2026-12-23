// Exercise the shipped native executable and Wasm module with the same input.
// Run from any directory after building both. No temporary files are needed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { initMatter } from '../web/matter.mjs';

const at = name => new URL('../' + name, import.meta.url);
const binary = fileURLToPath(at(process.platform === 'win32' ? 'matter.exe' : 'matter'));
const runtime = await initMatter(await readFile(at('web/matter.wasm')));
try {
  const recipe = JSON.parse(await readFile(at('factory.json'), 'utf8'));
  const session = runtime.create(recipe);
  const frame = (观察者, 范围) => ({ 动作: '视野', 观察者, 范围 });
  const front = frame(0, [[0,0],[4,0]]), side = frame(1, [[4,0],[8,0]]);
  const edit = { ...recipe.步骤[1], 版本: session.request({ 动作: '状态' }).版本 };
  const save = { 动作: '存档' };
  const commands = [front, side, edit, save, edit, front, frame(0, []),
    { 动作: '推进', 时长: 5 }, side, front, { 动作: '审计' }, save];
  const result = spawnSync(binary, ['live', fileURLToPath(at('factory.json'))], {
    input: commands.map(c => JSON.stringify(c)).join('\n') + '\n', encoding: 'utf8',
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  const replies = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(replies.length, commands.length);
  for (const [i, command] of commands.entries()) {
    const reply = session.request(command);
    assert.deepEqual(reply, replies[i], `Divergence at request ${i + 1}: ${command.动作}`);
    assert.equal(Boolean(reply.错误), i === 4, `Unexpected status at request ${i + 1}`);
  }
  assert.equal(replies[3].待执行, 1);
  assert.equal(replies[7].结果.length, 2);
  assert.deepEqual(replies[8].结果.重建.map(c => c.X), [4, 8]);
  assert.equal(replies.at(-1).待执行, 0);
  assert.deepEqual(replies.at(-1).结果, JSON.parse(session.save()));
  console.log(`CLI/Wasm: ${commands.length} matching replies, including two checkpoints.`);
} finally { runtime.close(); }
