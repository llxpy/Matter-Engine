// Each GPU transform occupies two vec4s. Select at most 16 disjoint runs,
// bridging the shortest gaps first when many sparse edits arrive together.
class PoseUploads {
  constructor() {
    this.dirty = new Uint8Array(256);
    this.gaps = new Uint8Array(256);
    this.begin = 256;
    this.end = -1;
  }
  mark(slot) {
    this.dirty[slot] = 1;
    this.begin = Math.min(this.begin, slot);
    this.end = Math.max(this.end, slot);
  }
  flush(gl, data) {
    const { dirty, gaps, begin, end } = this;
    if (end < begin) return 0;
    // Histogram of gaps; keep the 15 largest, breaking ties by slot order.
    let previous = begin,
      runs = 1;
    gaps.fill(0);
    for (let i = begin + 1; i <= end; i++) {
      if (!dirty[i]) continue;
      const gap = i - previous - 1;
      if (gap) {
        gaps[gap]++;
        runs++;
      }
      previous = i;
    }
    let threshold = 1,
      bridge = runs - 16;
    while (bridge > gaps[threshold]) bridge -= gaps[threshold++];
    let start = begin,
      bytes = 0;
    previous = begin;
    for (let i = begin + 1; i <= end + 1; i++) {
      const final = i > end;
      if (!final && !dirty[i]) continue;
      const gap = i - previous - 1;
      if (final || gap > threshold || (gap === threshold && bridge-- <= 0)) {
        const slots = previous - start + 1;
        gl.bufferSubData(
          gl.UNIFORM_BUFFER,
          start * 32,
          data,
          start * 8,
          slots * 8,
        );
        bytes += slots * 32;
        start = i;
      }
      previous = i;
    }
    dirty.fill(0, begin, end + 1);
    this.begin = 256;
    this.end = -1;
    return bytes;
  }
}
export { PoseUploads };
