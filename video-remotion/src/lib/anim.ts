/**
 * 动画工具 —— 所有运动都从这里出，保证同一套缓动曲线。
 *
 * 硬规矩（对应「不得跳变」要求）：
 *   1. 任何帧号只能来自 useCurrentFrame()，不许读 CSS 动画状态；
 *   2. 进入/退出一律用 interpolate + clamp，帧号越界不产生 NaN；
 *   3. 需要惯性时用 spring，但只用于「落位」，不用于「弹跳」。
 */
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { MOTION } from '../config/theme';

export const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

/** 归一化进度 0–1，符号方向明确 */
export function progress(frame: number, from: number, to: number): number {
  if (to <= from) return frame >= to ? 1 : 0;
  return interpolate(frame, [from, to], [0, 1], clamp);
}

/** 三档缓动，够用就行，多了反而乱 */
export const ease = {
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  in: (t: number) => t * t * t,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

/** 进入动画：0→1，带位移与淡入 */
export function useEnter(startFrame: number, distance = 26, durationSec = MOTION.enter) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = Math.max(1, Math.round(durationSec * fps));
  const t = progress(frame, startFrame, startFrame + d);
  const e = ease.out(t);
  return {
    /** 0–1 */
    t: e,
    opacity: t,
    translateY: (1 - e) * distance,
    /** 直接可用的 style */
    style: {
      opacity: t,
      transform: `translateY(${(1 - e) * distance}px)`,
    } as React.CSSProperties,
  };
}

/** 退出动画：在 [start, end] 区间内 1→0 */
export function useExit(startFrame: number, durationSec = MOTION.exit) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = Math.max(1, Math.round(durationSec * fps));
  return 1 - progress(frame, startFrame, startFrame + d);
}

/** 落位弹簧：定值 0→1，不超调（超调用 springPop） */
export function useSettle(startFrame: number, pop = false) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const v = spring({
    frame: frame - startFrame,
    fps,
    config: pop ? MOTION.springPop : MOTION.spring,
  });
  return Math.max(0, Math.min(1.15, v));
}

/** 组合：淡入 + 上浮，最常用 */
export function useRise(startFrame: number, distance = 22, delaySec = 0) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = startFrame + Math.round(delaySec * fps);
  const t = progress(frame, s, s + Math.round(MOTION.enter * fps));
  const e = ease.out(t);
  return { opacity: t, y: (1 - e) * distance, t: e };
}

/** 数值插值（整数步进，用于计数器） */
export function valueAt(frame: number, from: number, to: number, startFrame: number, endFrame: number): number {
  const t = ease.out(progress(frame, startFrame, endFrame));
  return from + (to - from) * t;
}
