/**
 * S08 闭环（80–100s）
 *
 * 参考片功能：把「改完就过」这件事做成可见的三态 —— 同一块板，三个版本，三次检查。
 *
 * 结构：
 *   三张卡片横向排开，各自带真实结论（PASS / FAIL 5 / PASS）与条数；
 *   底部 compare 行给出 IMPROVED −5，和前面 S06 的 REGRESSED +2 形成对照。
 *
 * 技术点：卡片用一步步「点亮」的进度条而不是整块淡入，让「跑一遍」有过程感。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BoardShot } from '../components/BoardShot';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

const ASSETS = ['board-full', 'board-defects', 'board-full'] as const;

export const S08ClosedLoop: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const T = useTimeScale(scale);

  const states = COPY.s08.states;
  const cardW = 480;
  const gap = 60;
  const startX = (STAGE.width - (cardW * 3 + gap * 2)) / 2;

  return (
    <AbsoluteFill>
      <Backdrop />
      <Tag index="08 / 12" start={4} left={COPY.s08.kicker} />

      {/* 标题 */}
      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          top: 178,
          fontFamily: FONTS.display,
          fontSize: 66,
          fontWeight: 800,
          lineHeight: 1.14,
          letterSpacing: '-0.02em',
          color: COLORS.ink,
          opacity: ease.out(progress(frame, T(0.1), T(0.8))),
          transform: `translateY(${(1 - ease.out(progress(frame, T(0.1), T(0.8)))) * 14}px)`,
        }}
      >
        {COPY.s08.title.split('|').map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>

      {/* 三张态卡片 */}
      {states.map((st, i) => {
        const s = T(0.6 + i * 0.85);
        const t = ease.out(progress(frame, s, s + T(0.25)));
        // 卡片内的「检查进度条」走完才显示结论，模拟真的跑了一遍
        const run = progress(frame, s + T(0.25), s + T(1.1));
        const done = run >= 1;
        const isPass = st.verdict === 'PASS';
        const accent = isPass ? COLORS.ok : COLORS.accent;
        const cx = startX + i * (cardW + gap) + cardW / 2;

        return (
          <div
            key={st.label}
            style={{
              position: 'absolute',
              left: startX + i * (cardW + gap),
              top: 400,
              width: cardW,
              opacity: t,
              transform: `translateY(${(1 - t) * 22}px)`,
            }}
          >
            {/* 板图缩略 */}
            <div style={{ height: 246, position: 'relative', marginBottom: 26 }}>
              <BoardShot asset={ASSETS[i]} cx={cardW / 2} cy={123} width={392} opacity={0.9} />
            </div>

            <div style={{ fontFamily: FONTS.body, fontSize: 22, color: COLORS.dim, letterSpacing: '0.1em', marginBottom: 10 }}>
              {st.label}
            </div>

            {/* 结论 */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 54,
                  fontWeight: 800,
                  letterSpacing: '-0.01em',
                  color: done ? accent : COLORS.faint,
                }}
              >
                {st.verdict}
              </span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 26,
                  color: done ? COLORS.dimmer : COLORS.faint,
                  opacity: done ? 1 : 0.4,
                }}
              >
                {st.count} 条
              </span>
            </div>

            <div style={{ marginTop: 12, fontFamily: FONTS.mono, fontSize: 18, color: COLORS.dimmer }}>{st.note}</div>

            {/* 跑一遍的进度条 */}
            <div style={{ marginTop: 18, height: 3, background: COLORS.line, position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  height: 3,
                  width: `${run * 100}%`,
                  background: accent,
                  opacity: 0.9,
                }}
              />
            </div>
          </div>
        );
      })}

      {/* 底部 compare */}
      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          top: 884,
          display: 'flex',
          alignItems: 'baseline',
          gap: 20,
          opacity: progress(frame, T(3.5), T(4.2)),
        }}
      >
        <span style={{ fontFamily: FONTS.mono, fontSize: 26, color: COLORS.dim }}>{COPY.s08.compare.from}</span>
        <span style={{ color: COLORS.dimmer, fontFamily: FONTS.mono, fontSize: 26 }}>→</span>
        <span style={{ fontFamily: FONTS.mono, fontSize: 30, fontWeight: 700, color: COLORS.ok }}>{COPY.s08.compare.to}</span>
        <span style={{ fontFamily: FONTS.mono, fontSize: 21, color: COLORS.ok, letterSpacing: '0.1em', marginLeft: 10 }}>
          {COPY.s08.compare.verdict} · −{COPY.s08.compare.removed}
        </span>
      </div>

      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          bottom: 82,
          fontFamily: FONTS.body,
          fontSize: 22,
          color: COLORS.dimmer,
          opacity: progress(frame, T(4.6), T(5.4)),
        }}
      >
        {COPY.s08.footnote}
      </div>
    </AbsoluteFill>
  );
};
