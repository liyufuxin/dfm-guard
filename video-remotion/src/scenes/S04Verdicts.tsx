/**
 * S04 判定（16–21s）
 *
 * 参考片功能：给出结论清单 —— 左边的「谁」、中间的「什么」、右边的「多重」。
 * 三条判定逐行落下，右侧计数从 0 滚到位，最后一行汇总收口。
 *
 * 技术点：
 *   - 行入场用「从上往下错峰」，每行 delay 0.28s，读完刚好 1.4s；
 *   - 等级不是文字而是色块 + 字母，靠颜色区分（P0 红 / P1 黄 / P2 蓝）；
 *   - 计数用 Counter，起始帧和最后一行同一时刻，让「数完 → 读完」同步。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Counter } from '../components/Counter';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

const levelColor = (lv: string) => (lv === 'P0' ? COLORS.accent : lv === 'P1' ? COLORS.warn : COLORS.info);

export const S04Verdicts: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // 幕内时间缩放：同一组件复用到不同时长的幕时，所有时间点整体乘 scale
  const T = useTimeScale(scale);

  const rows = COPY.s04.rows;
  const countsStart = (0.42 + rows.length * 0.26 + 0.06) * fps;

  return (
    <AbsoluteFill>
      <Backdrop />

      <Tag index="04 / 12" start={4} left={COPY.s04.kicker} />

      {/* 标题：左上，只出现一次，不参与逐行节奏 */}
      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          top: 158,
          fontFamily: FONTS.display,
          fontSize: 74,
          fontWeight: 800,
          lineHeight: 1.14,
          letterSpacing: '-0.02em',
          color: COLORS.ink,
          opacity: ease.out(progress(frame, T(0.05), T(0.62))),
          transform: `translateY(${(1 - ease.out(progress(frame, T(0.05), T(0.62)))) * 14}px)`,
        }}
      >
        {COPY.s04.title.split('|').map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>

      {/* 判定行 */}
      <div style={{ position: 'absolute', left: STAGE.padX, top: 372, width: 1180 }}>
        {rows.map((r, i) => {
          const s = (0.42 + i * 0.26) * fps;
          const t = ease.out(progress(frame, s, s + T(0.55)));
          const c = levelColor(r.level);
          return (
            <div
              key={r.rule}
              style={{
                display: 'grid',
                gridTemplateColumns: '300px 1fr 90px',
                alignItems: 'center',
                padding: '44px 0',
                borderTop: `1px solid ${COLORS.line}`,
                opacity: t,
                transform: `translateY(${(1 - t) * 18}px)`,
              }}
            >
              <span style={{ fontFamily: FONTS.mono, fontSize: 27, color: COLORS.dim, letterSpacing: '0.02em' }}>
                {r.rule}
              </span>
              <span style={{ fontFamily: FONTS.body, fontSize: 44, fontWeight: 700, color: COLORS.ink, letterSpacing: '-0.01em' }}>
                {r.verdict}
              </span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: c,
                  border: `1.5px solid ${c}`,
                  borderRadius: 4,
                  padding: '4px 0',
                  textAlign: 'center',
                  opacity: 0.95,
                }}
              >
                {r.level}
              </span>
            </div>
          );
        })}
        <div style={{ borderTop: `1px solid ${COLORS.line}` }} />
      </div>

      {/* 右侧计数 */}
      <div style={{ position: 'absolute', right: STAGE.padX, top: 392, width: 400, textAlign: 'right' }}>
        {COPY.s04.counts.map((c, i) => {
          const s = countsStart + i * T(0.18);
          const col = levelColor(c.k);
          return (
            <div key={c.k} style={{ marginBottom: 34 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 14 }}>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 22,
                    color: col,
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    opacity: progress(frame, s, s + T(0.3)),
                  }}
                >
                  {c.k}
                </span>
                <Counter to={c.v} start={s} size={92} color={c.v > 0 ? col : COLORS.dimmer} weight={700} />
              </div>
              <div
                style={{
                  fontFamily: FONTS.body,
                  fontSize: 19,
                  color: COLORS.dimmer,
                  marginTop: 2,
                  opacity: progress(frame, s, s + T(0.4)),
                }}
              >
                {c.note}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          bottom: 96,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          opacity: progress(frame, countsStart + T(0.8), countsStart + T(1.4)),
        }}
      >
        <span style={{ width: 8, height: 8, borderRadius: 4, background: COLORS.accent }} />
        <span style={{ fontFamily: FONTS.mono, fontSize: 24, color: COLORS.dim, letterSpacing: '0.06em' }}>{COPY.s04.footnote}</span>
      </div>
    </AbsoluteFill>
  );
};
