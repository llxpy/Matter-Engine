// Share disposable resources within one graphics context. Active leases are
// never evicted; only the cold cache is bounded. Real world state lives elsewhere.
class ResourceScheduler {
  constructor({ cacheBytes = 8 * 1024 * 1024, idleMs = 1800 } = {}) {
    this.cacheBytes = cacheBytes;
    this.idleMs = idleMs;
    this.live = new Map();
    this.cold = new Map();
    this.bytes =
      this.idleBytes =
      this.peak =
      this.loads =
      this.hits =
      this.frees =
        0;
  }
  acquire(key, create) {
    let entry = this.live.get(key);
    if (!entry) {
      // A failed factory must never leave a placeholder or a phantom lease.
      const resource = create();
      entry = { resource, refs: 0 };
      this.live.set(key, entry);
      this.bytes += resource.bytes;
      this.peak = Math.max(this.bytes, this.peak);
      this.loads++;
    } else {
      this.hits++;
      if (this.cold.delete(key)) {
        clearTimeout(entry.timer);
        this.idleBytes -= entry.resource.bytes;
      }
    }
    entry.refs++;
    let released = false;
    return {
      value: entry.resource.value,
      release: (cache = false) => {
        if (released) return;
        released = true;
        if (--entry.refs) return;
        if (!cache || !this.idleMs || entry.resource.bytes > this.cacheBytes) {
          this.drop(key);
          return;
        }
        this.cold.set(key, entry);
        this.idleBytes += entry.resource.bytes;
        entry.timer = setTimeout(() => this.drop(key), this.idleMs);
        while (this.idleBytes > this.cacheBytes)
          this.drop(this.cold.keys().next().value);
      },
    };
  }
  drop(key) {
    const entry = this.live.get(key);
    if (!entry || entry.refs) return;
    if (this.cold.delete(key)) {
      clearTimeout(entry.timer);
      this.idleBytes -= entry.resource.bytes;
    }
    this.live.delete(key);
    this.bytes -= entry.resource.bytes;
    this.frees++;
    entry.resource.dispose();
  }
  trim() {
    for (const key of this.cold.keys()) this.drop(key);
  }
  stats() {
    const { bytes, idleBytes, peak, loads, hits, frees } = this;
    return {
      bytes,
      idleBytes,
      peak,
      loads,
      hits,
      frees,
      active: this.live.size - this.cold.size,
    };
  }
}

// Conservative sphere/plane test. Mirrored draws reflect the centre too.
function visibleSphere(camera, [x, y, z], radius, mirror = false) {
  const { eye, forward, right, up, w, h, fov } = camera;
  const dx = x - eye[0],
    dy = (mirror ? -y : y) - eye[1],
    dz = z - eye[2];
  const dot = (a) => a[0] * dx + a[1] * dy + a[2] * dz;
  const depth = dot(forward),
    v = Math.tan((fov * Math.PI) / 360),
    u = (v * w) / h;
  return (
    depth + radius > 0 &&
    Math.abs(dot(right)) <= depth * u + radius * Math.hypot(1, u) &&
    Math.abs(dot(up)) <= depth * v + radius * Math.hypot(1, v)
  );
}
export { ResourceScheduler, visibleSphere };
