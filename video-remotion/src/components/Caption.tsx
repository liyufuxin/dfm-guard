/**
 * 画面字幕块 —— 左下角「幕次 + 一句结论 + 佐证」。
 *
 * 参考片的字幕永远贴在左下，不和主体图形抢位置：
 *   角标（小、灰）  →  结论（大、暖白）  →  佐证（小、暗，等宽）
 * 上面那条细线会随字幕进场从左侧拉出来，给一个「这句话说完了」的收束感。
 */
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS, MOTION, SIZE, STAGE } from '../config/theme';
import { ease, progress } from '../lib/anim';

type Props = {
  /** 角标，如「一 / 问题」 */
  kicker?: string;
  /** 主句 */
  head: string;
  /** 佐证行，可多行 */
  sub?: string[];
  /** 起始帧 */
  start: number;
  /** 线的宽度 */
  ruleWidth?: number;
  /** 自定义左边距 */
  left?: number;
  bottom?: number;
  /** 强调色：把主句里的某些字染红 */
  accentWords?: string[];
};

export const Caption: React.FC<Props> = ({
  kicker,
  head,
  sub,
  start,
  ruleWidth = 96,
  left = STAGE.padX,
  bottom = 92,
  accentWords = [],
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const tRule = ease.out(progress(frame, start, start + 0.5 * fps));
  const tHead = progress(frame, start + 0.12 * fps, start + (0.12 + MOTION.enter) * fps);
  const tSub = progress(frame, start + 0.34 * fps, start + (0.34 + MOTION.enter) * fps);

  const renderHead = () => {
    if (!accentWords.length) return head;
    const parts = head.split(new RegExp(`(${accentWords.join('|')})`, 'g'));
    return parts.map((p, i) =>
      accentWords.includes(p) ? (
        <span key={i} style={{ color: COLORS.accent }}>
          {p}
        </span>
      ) : (
        <span key={i}>{p}</span>
      )
    );
  };

  return (
    <div style={{ position: 'absolute', left, bottom, maxWidth: 1180 }}>
      <div
        style={{
          width: ruleWidth * tRule,
          height: 3,
          background: COLORS.accent,
          marginBottom: 20,
          opacity: 0.9,
        }}
      />
      {kicker ? (
        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: SIZE.label,
            letterSpacing: '0.22em',
            color: COLORS.dimmer,
            marginBottom: 14,
            opacity: tHead,
          }}
        >
          {kicker}
        </div>
      ) : null}
      <div
        style={{
          fontFamily: FONTS.display,
          fontSize: SIZE.subtitle,
          fontWeight: 700,
          lineHeight: 1.24,
          letterSpacing: '-0.01em',
          color: COLORS.ink,
          opacity: tHead,
          transform: `translateY(${(1 - ease.out(tHead)) * 18}px)`,
        }}
      >
        {renderHead()}
      </div>
      {sub?.length ? (
        <div
          style={{
            marginTop: 18,
            fontFamily: FONTS.body,
            fontSize: SIZE.body * 0.72,
            lineHeight: 1.5,
            color: COLORS.dim,
            opacity: tSub,
            transform: `translateY(${(1 - ease.out(tSub)) * 14}px)`,
          }}
        >
          {sub.map((s, i) => (
            <div key={i}>{s}</div>
          ))}
        </div>
      ) : null}
    </div>
  );
};
