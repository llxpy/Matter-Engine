import './wasm_exec.js';

let sequence = 0;

function json(input) {
  if (typeof input === 'string') return input;
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('需要 JSON 对象或 JSON 字符串');
  }
  const text = JSON.stringify(input);
  if (typeof text !== 'string') throw new TypeError('无法序列化输入');
  return text;
}

async function moduleBytes() {
  const response = await fetch(new URL('./matter.wasm', import.meta.url));
  if (!response.ok) throw new Error(`读取 matter.wasm 失败：HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** Start one Go runtime. Pass a Uint8Array (including Node Buffer) for offline use. */
export async function initMatter(bytes) {
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(bytes ?? await moduleBytes(), go.importObject);
  let key;
  do { key = `__matter_sdk_ready_${++sequence}`; } while (key in globalThis);
  go.argv = ['matter.wasm', key];
  let dispatch = null;
  try {
    await new Promise((resolve, reject) => {
      let registered = false;
      globalThis[key] = fn => {
        registered = true;
        dispatch = fn;
        resolve();
      };
      go.run(instance).then(() => {
        dispatch = null;
        if (!registered) reject(new Error('Matter 运行时在注册之前退出'));
      }, err => {
        dispatch = null;
        reject(err);
      });
    });
  } finally {
    delete globalThis[key];
  }

  function call(op, id = '', data = '') {
    if (!dispatch) throw new Error('Matter 运行时已关闭');
    const reply = dispatch(op, id, data);
    if (typeof reply !== 'string') throw new Error(reply?.error ?? 'Matter 返回格式无效');
    return reply;
  }

  function open(op, data) {
    let id = call(op, '', json(data));
    function invoke(action, payload) {
      if (!id) throw new Error('会话已关闭');
      return call(action, id, payload);
    }
    return Object.freeze({
      request(command) { return JSON.parse(invoke('request', json(command))); },
      save() { return invoke('save'); },
      close() {
        if (id && dispatch) call('close', id);
        id = '';
      },
    });
  }

  return Object.freeze({
    create(scene) { return open('create', scene); },
    load(snapshot) { return open('load', snapshot); },
    close() {
      if (!dispatch) return;
      const shutdown = dispatch;
      dispatch = null;
      shutdown('shutdown', '', '');
    },
  });
}
