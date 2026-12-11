/**
 * 数值滚动 —— 强调数字从 0 滚到目标值。
 *
 * 用等宽字体 + 定宽，保证位数变化时不抖动（0.018 → 0.31 这种位数跳变最容易抖）。
 * 小数位数由 decimals 控制，滚动过程中也按同一精度显示，不会出现 0.0 突然变 0.31。
 */
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS } from '../config/theme';
import { ease, progress } from '../lib/anim';

type Props = {
  /** 目标值 */
  to: number;
  /** 起始帧 */
  start: number;
  /** 滚动时长（秒） */
  durationSec?: number;
  /** 小数位 */
  decimals?: number;
  size?: number;
  color?: string;
  weight?: number;
  /** 单位，跟数字同基线，小一号 */
  unit?: string;
  unitColor?: string;
  /** 数字前的符号，如 ¥ 或 < */
  prefix?: string;
};

export const Counter: React.FC<Props> = ({
  to,
  start,
  durationSec = 0.9,
  decimals = 0,
  size = 120,
  color = COLORS.ink,
  weight = 800,
  unit,
  unitColor = COLORS.dimmer,
  prefix,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = ease.out(progress(frame, start, start + durationSec * fps));
  const v = to * t;
  // 用 toFixed 而不是舍入后再格式化，避免滚动中位数抖动
  const text = v.toFixed(decimals);
  // 起始帧之前整块不出现 —— 否则会先看到一个「0.00」再开始滚，很突兀
  const visible = progress(frame, start - 2, start + 2);

  return (
    <div
      style={{
        opacity: visible,
        fontFamily: FONTS.mono,
        fontSize: size,
        fontWeight: weight,
        lineHeight: 1,
        color,
        letterSpacing: '-0.03em',
        display: 'flex',
        alignItems: 'baseline',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {prefix ? <span style={{ fontSize: size * 0.5, marginRight: 4 }}>{prefix}</span> : null}
      <span style={{ minWidth: `${(text.length + 1) * 0.62}ch` }}>{text}</span>
      {unit ? (
        <span style={{ fontFamily: FONTS.body, fontSize: size * 0.34, color: unitColor, marginLeft: 10, fontWeight: 600 }}>
          {unit}
        </span>
      ) : null}
    </div>
  );
};
