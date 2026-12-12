/**
 * S09 AI 说了谎（100–122s）
 *
 * 全集最值钱的一段：AI 说「已完成、可下单」，本工具逐条比对，五条对不上、一条无法核实，
 * 最后给出 REFUSED。
 *
 * 叙事顺序刻意做成：先亮 AI 的原话（大字、无障碍）→ 再一条条打叉 → 最后砸出 REFUSED。
 * 参考片里这种「先立后破」的段落，破的那一下通常只用一个字/一个词，不解释。
 *
 * 技术点：
 *   - 六行声明逐行落，每行的「实测」列用等宽字，和「声明」列形成对照；
 *   - 打叉不是图标，是行右侧一条从 0 划到满的红线（SVG），比 icon 更像批注。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

export const S09Refused: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const T = useTimeScale(scale);

  const rows = COPY.s09.rows;
  const rowsStart = 1.5;
  const verdictAt = rowsStart + rows.length * 0.62 + 0.05;

  const verdictIn = ease.out(progress(frame, T(verdictAt), T(verdictAt + 0.7)));

  return (
    <AbsoluteFill>
      <Backdrop />
      <Tag index="09 / 12" start={4} left={COPY.s09.kicker} />

      {/* 左：AI 原话 */}
      <div style={{ position: 'absolute', left: STAGE.padX, top: 196, width: 700 }}>
        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: 17,
            letterSpacing: '0.2em',
            color: COLORS.dimmer,
            opacity: progress(frame, T(0.1), T(0.6)),
          }}
        >
          {COPY.s09.claimBy}
        </div>

        <div
          style={{
            marginTop: 22,
            fontFamily: FONTS.body,
            fontSize: 40,
            fontWeight: 700,
            lineHeight: 1.42,
            color: COLORS.ink,
            opacity: ease.out(progress(frame, T(0.25), T(1.0))),
            transform: `translateY(${(1 - ease.out(progress(frame, T(0.25), T(1.0)))) * 16}px)`,
          }}
        >
          「{COPY.s09.claim}」
        </div>

        {/* REFUSED */}
        <div style={{ marginTop: 92, opacity: verdictIn, transform: `translateY(${(1 - verdictIn) * 20}px)` }}>
          <div
            style={{
              fontFamily: FONTS.mono,
              fontSize: 104,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              lineHeight: 1,
              color: COLORS.accent,
            }}
          >
            <span style={{ fontSize: 62, marginRight: 18, verticalAlign: 10 }}>✕</span>
            {COPY.s09.verdict}
          </div>
          <div style={{ marginTop: 26, height: 4, width: 120 * verdictIn, background: COLORS.accent, opacity: 0.85 }} />
          <div style={{ marginTop: 24, fontFamily: FONTS.mono, fontSize: 24, color: COLORS.dim, letterSpacing: '0.04em' }}>
            {COPY.s09.tally}
          </div>
          <div style={{ marginTop: 34, fontFamily: FONTS.body, fontSize: 26, lineHeight: 1.56, color: COLORS.dimmer, maxWidth: 640 }}>
            {COPY.s09.footnote}
          </div>
        </div>
      </div>

      {/* 右：六条声明对照表 */}
      <div style={{ position: 'absolute', left: 900, top: 210, width: 890 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '56px 1fr 190px 210px',
            paddingBottom: 12,
            borderBottom: `1px solid ${COLORS.dimmer}`,
            opacity: progress(frame, T(0.3), T(0.9)),
          }}
        >
          {['', '声明项', 'AI 说的', '实测'].map((h) => (
            <span key={h} style={{ fontFamily: FONTS.body, fontSize: 16, letterSpacing: '0.16em', color: COLORS.dimmer }}>
              {h}
            </span>
          ))}
        </div>

        {rows.map((r, i) => {
          const s = T(rowsStart + i * 0.62);
          const t = ease.out(progress(frame, s, s + T(0.45)));
          // 批注红线：行入场后 0.2s 划过去
          const strike = progress(frame, s + T(0.2), s + T(0.7));
          const unknown = r.ok === null;
          const col = unknown ? COLORS.dimmer : COLORS.accent;

          return (
            <div
              key={r.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '56px 1fr 190px 210px',
                alignItems: 'baseline',
                padding: '21px 0',
                borderBottom: `1px solid ${COLORS.line}`,
                opacity: t,
                position: 'relative',
              }}
            >
              <span style={{ fontFamily: FONTS.mono, fontSize: 16, color: COLORS.faint }}>{r.id}</span>
              <span style={{ fontFamily: FONTS.body, fontSize: 23, color: COLORS.ink }}>{r.what}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 20, color: COLORS.dim }}>{r.said}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 21, color: col, fontWeight: 700 }}>{r.real}</span>

              {/* 划掉「AI 说的」那一列 */}
              <div
                style={{
                  position: 'absolute',
                  left: 456,
                  top: '50%',
                  height: 2,
                  width: `${190 * strike}px`,
                  background: col,
                  opacity: 0.75,
                }}
              />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
