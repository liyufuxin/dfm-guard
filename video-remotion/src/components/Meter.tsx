/**
 * 进度尺 —— SVG 画的横向刻度条，用来把「实测值 vs 下限」摆在一起看。
 *
 * 为什么不用 div 拼：刻度、超限段、标注点都要跟着同一个 scale 走，
 * SVG 里一个 viewBox 就解决了，换成 div 要算三遍。
 */
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS } from '../config/theme';
import { ease, progress } from '../lib/anim';

type Props = {
  /** 量程上限（画多长） */
  max: number;
  /** 实测值 */
  value: number;
  /** 判定下限 / 上限 */
  limit: number;
  /** 起始帧 */
  start: number;
  width?: number;
  height?: number;
  label?: string;
  unit?: string;
  /** 值在限值哪一侧算不合格：below = 低于下限不合格 */
  failWhen?: 'below' | 'above';
  decimals?: number;
};

export const Meter: React.FC<Props> = ({
  max,
  value,
  limit,
  start,
  width = 720,
  height = 84,
  label,
  unit = 'mm',
  failWhen = 'below',
  decimals = 3,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const barY = 38;
  const barH = 10;
  const t = ease.out(progress(frame, start, start + 0.8 * fps));
  const tLimit = ease.out(progress(frame, start + 0.35 * fps, start + 0.95 * fps));

  const pos = (v: number) => +((v / max) * width).toFixed(2);
  const fail = failWhen === 'below' ? value < limit : value > limit;
  const fillW = pos(value) * t;
  const accent = fail ? COLORS.accent : COLORS.ok;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'visible' }}>
      {/* 轨道 */}
      <rect x={0} y={barY} width={width} height={barH} rx={barH / 2} fill={COLORS.line} />
      {/* 实测段 */}
      <rect x={0} y={barY} width={Math.max(fillW, 0)} height={barH} rx={barH / 2} fill={accent} opacity={0.92} />
      {/* 限值刻度 */}
      <g opacity={tLimit}>
        <line x1={pos(limit)} y1={barY - 13} x2={pos(limit)} y2={barY + barH + 13} stroke={COLORS.ink} strokeWidth={1.6} strokeDasharray="3 4" />
        <text
          x={pos(limit)}
          y={barY - 14}
          fill={COLORS.dim}
          fontFamily={FONTS.mono}
          fontSize={15}
          textAnchor="middle"
        >
          限 {limit.toFixed(decimals)}
        </text>
      </g>
      {/* 实测值标注 */}
      <g opacity={t}>
        <circle cx={Math.max(fillW, 0)} cy={barY + barH / 2} r={5} fill={accent} />
        <text
          x={Math.min(Math.max(fillW, 0), width - 4)}
          y={barY + barH + 26}
          fill={accent}
          fontFamily={FONTS.mono}
          fontSize={17}
          fontWeight={700}
          textAnchor={pos(value) > width * 0.7 ? 'end' : 'start'}
        >
          {value.toFixed(decimals)} {unit}
        </text>
      </g>
      {/* 左侧标签画在轨道下方，和上面的限值刻度错开 */}
      {label ? (
        <text x={0} y={barY + barH + 26} fill={COLORS.dimmer} fontFamily={FONTS.body} fontSize={16} letterSpacing="0.08em">
          {label}
        </text>
      ) : null}
    </svg>
  );
};
