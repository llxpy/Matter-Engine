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

// Borrowed pose views. All vector slices and the ID lookup survive ordinary
// steps. JS owns this arena, so growing Go's Wasm memory cannot detach it.
class MotionArena {
  constructor() {
    this.values = new Float64Array(8 + 256 * 16);
    this.bytes = new Uint8Array(this.values.buffer);
    this.分块 = [];
    this.byId = new Map();
    this.changes = [];
    this.sequence = 0;
    this.awake = 0;
    // The transfer packet is overwritten even for a single update. Keep
    // stable, session-owned views for every pivot, center and velocity.
    this.vectors = new Float64Array(256 * 9);
  }
  read(size) {
    const a = this.values, count = a[3], parts = this.分块;
    const full = size === 64 + count * 128;
    const n = full ? count : (size - 64) / 80;
    if (a[7] !== 2 || !Number.isInteger(count) || count < 1 || count > 256 ||
        (!full && (parts.length !== count || !Number.isInteger(n) || n < 0 || n > count)))
      throw Error('姿态缓冲区版本或长度错误');
    this.时刻 = a[0]; this.版本 = a[1]; this.待执行 = a[2];
    this.碰撞次数 = a[4]; this.落地次数 = a[5]; this.moved = !!a[6];
    this.byteLength = size;
    this.sequence++;
    this.full = full;
    const rebuild = full && parts.length !== count;
    if (rebuild) this.byId.clear();
    if (full) this.awake = 0;
    this.changes.length = n;
    for (let i = 0; i < n; i++) {
      const k = 8 + (full ? 16 : 10) * i;
      let p = full ? parts[i] : this.byId.get(a[k]);
      if (full) {
        if (!p) {
          const v = this.vectors, j = 9 * i;
          p = parts[i] = { 原重心: v.subarray(j,j+3), 重心: v.subarray(j+3,j+6), 速度: v.subarray(j+6,j+9) };
        }
        p.首编号 = a[k]; p.质量 = a[k+1];
        for (let j = 0; j < 3; j++) p.原重心[j] = a[k+2+j];
        p.转动惯量 = a[k+13]; p.回弹 = a[k+14];
        if (rebuild) this.byId.set(p.首编号, p);
      } else {
        if (!p) throw Error('增量姿态缺少对应分块');
        if (!p.休眠) this.awake--;
      }
      const t = k + (full ? 5 : 1);
      for (let j = 0; j < 3; j++) {
        p.重心[j] = a[t+j]; p.速度[j] = a[t+j+3];
      }
      p.转角 = a[t+6]; p.角速度 = a[t+7]; p.休眠 = !!a[k+(full ? 15 : 9)];
      if (!p.休眠) this.awake++;
      p.cos = Math.cos(p.转角); p.sin = Math.sin(p.转角);
      this.changes[i] = p;
    }
    return this;
  }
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
    let id = call(op, '', json(data)), arena;
    function invoke(action, payload) {
      if (!id) throw new Error('会话已关闭');
      return call(action, id, payload);
    }
    return Object.freeze({
      request(command) { return JSON.parse(invoke('request', json(command))); },
      // step=true combines one ordinary physics tick and pose delivery.
      // null means a queued event needs request(推进); no time was consumed.
      motionFrame(step = false) {
        if (!id || !dispatch) throw new Error('会话已关闭');
        arena ??= new MotionArena();
        const size = dispatch(step ? 'step' : 'poses', id, arena.bytes);
        if (typeof size !== 'number') throw Error(size?.error ?? '姿态传输失败');
        return size ? arena.read(size) : null;
      },
      save() { return invoke('save'); },
      close() {
        if (id && dispatch) call('close', id);
        id = '';
        arena = null;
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
