/**
 * 确定性随机 —— 颗粒、散点、抖动一律走这里。
 *
 * 为什么要它：Remotion 逐帧渲染时每一帧都可能在不同进程里跑，
 * 用 Math.random() 每次结果不同，成片会出现「雪花乱跳」，无法复现。
 * 这里用 mulberry32 + 固定 seed，同一个 frame 永远得到同一组数。
 */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 按 frame 取一组数：同一帧永远同一结果，帧间才有变化 */
export function seeded(frame: number, seed = 42) {
  const rnd = mulberry32(seed * 9973 + Math.floor(frame) * 7919);
  return {
    next: rnd,
    /** 区间随机 */
    between: (a: number, b: number) => a + rnd() * (b - a),
    /** 正负抖动 */
    jitter: (amp: number) => (rnd() * 2 - 1) * amp,
    /** 整数 */
    int: (a: number, b: number) => Math.floor(a + rnd() * (b - a + 1)),
  };
}

/** 固定的一串数，用于「静态随机分布」（比如背景散点坐标，不该逐帧变） */
export function fixedList(count: number, seed = 7, xMax = 1, yMax = 1) {
  const r = mulberry32(seed);
  return Array.from({ length: count }, () => ({ x: r() * xMax, y: r() * yMax, r: r() }));
}
