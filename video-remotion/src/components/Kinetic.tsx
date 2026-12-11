/**
 * 逐字入场 —— 参考片的标题是一个字一个字「落」下来的，不是整块淡入。
 *
 * 每条字幕由「|」分段，段内逐字。
 * 大字用 font-weight 800、字距略负，这是参考片的标题观感。
 */
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS, MOTION } from '../config/theme';
import { ease, progress } from '../lib/anim';

type Props = {
  /** 文案，用 | 分段 */
  text: string;
  /** 起始帧（相对当前 Sequence） */
  start: number;
  /** 字号 */
  size?: number;
  /** 每字间隔（秒） */
  stagger?: number;
  /** 单字入场时长（秒） */
  per?: number;
  color?: string;
  weight?: number;
  lineHeight?: number;
  align?: 'left' | 'center';
  /** 段与段的额外间隔（秒） */
  lineGap?: number;
  style?: React.CSSProperties;
};

export const Kinetic: React.FC<Props> = ({
  text,
  start,
  size = 96,
  stagger = 0.045,
  per = 0.42,
  color = COLORS.ink,
  weight = 800,
  lineHeight = 1.08,
  align = 'left',
  lineGap = 0.16,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const lines = text.split('|');
  let cursor = start;

  return (
    <div
      style={{
        fontFamily: FONTS.display,
        fontSize: size,
        fontWeight: weight,
        lineHeight,
        letterSpacing: '-0.02em',
        color,
        textAlign: align,
        ...style,
      }}
    >
      {lines.map((line, li) => {
        const lineStart = cursor;
        cursor += line.length * stagger * fps + lineGap * fps;
        return (
          <div key={li} style={{ whiteSpace: 'nowrap' }}>
            {Array.from(line).map((ch, ci) => {
              const s = lineStart + ci * stagger * fps;
              const t = progress(frame, s, s + per * fps);
              const e = ease.out(t);
              return (
                <span
                  key={ci}
                  style={{
                    display: 'inline-block',
                    opacity: t,
                    transform: `translateY(${(1 - e) * size * 0.34}px)`,
                    // 空格不占位宽会塌，用 fixed width 顶住
                    width: ch === ' ' ? size * 0.28 : undefined,
                  }}
                >
                  {ch === ' ' ? '\u00A0' : ch}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
