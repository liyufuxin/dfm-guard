/**
 * S11 换哪家模型都一样（140–156s）
 *
 * 参考片功能：把「不是我一个人的结论」摆成一张表 —— 基线一行 + 四家实测一行行落下。
 *
 * 关键在表头顺序：基线（规则引擎）放在最上面，且视觉上更亮。
 * 因为这段真正要说的是「事实由规则引擎产出，模型只负责转述」，
 * 如果让模型看起来像主角，整条叙事就本末倒置了。
 *
 * 技术点：表是等宽 + 右对齐数值列；每行用同一条基线分隔，值列宽度固定，不抖动。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

const COLS = '300px 260px 150px 170px';

export const S11Matrix: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const T = useTimeScale(scale);

  const b = COPY.s11.baseline;
  const models = COPY.s11.models;
  const headIn = progress(frame, T(0.3), T(0.9));

  return (
    <AbsoluteFill>
      <Backdrop />
      <Tag index="11 / 12" start={4} left={COPY.s11.kicker} />

      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          top: 172,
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
        {COPY.s11.title.split('|').map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>

      <div style={{ position: 'absolute', left: STAGE.padX, top: 358, width: 880 + 220 }}>
        {/* 表头 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: COLS,
            paddingBottom: 12,
            borderBottom: `1px solid ${COLORS.dimmer}`,
            opacity: headIn,
          }}
        >
          {['被测对象', '模型', 'P0 覆盖', '中位耗时'].map((h, i) => (
            <span
              key={h}
              style={{
                fontFamily: FONTS.body,
                fontSize: 16,
                letterSpacing: '0.16em',
                color: COLORS.dimmer,
                textAlign: i >= 2 ? 'right' : 'left',
              }}
            >
              {h}
            </span>
          ))}
        </div>

        {/* 基线行：先出，且更亮 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: COLS,
            alignItems: 'baseline',
            padding: '30px 0',
            borderBottom: `1px solid ${COLORS.line}`,
            opacity: ease.out(progress(frame, T(0.55), T(1.0))),
            background: `linear-gradient(90deg, rgba(226,84,58,0.07), rgba(226,84,58,0) 70%)`,
          }}
        >
          <span style={{ fontFamily: FONTS.body, fontSize: 28, fontWeight: 700, color: COLORS.ink }}>
            {b.name}
            <span
              style={{
                fontFamily: FONTS.mono,
                fontSize: 15,
                color: COLORS.accent,
                border: `1.2px solid ${COLORS.accent}`,
                borderRadius: 3,
                padding: '1px 7px',
                marginLeft: 12,
                verticalAlign: 3,
              }}
            >
              {b.tag}
            </span>
          </span>
          <span style={{ fontFamily: FONTS.mono, fontSize: 17, color: COLORS.dimmer }}>本地确定性计算</span>
          <span style={{ fontFamily: FONTS.mono, fontSize: 26, fontWeight: 700, color: COLORS.ok, textAlign: 'right' }}>{b.cover}</span>
          <span style={{ fontFamily: FONTS.mono, fontSize: 24, color: COLORS.ink, textAlign: 'right' }}>{b.ms}</span>
        </div>

        {/* 四家模型 */}
        {models.map((m, i) => {
          const s = T(1.2 + i * 0.42);
          const t = ease.out(progress(frame, s, s + T(0.45)));
          return (
            <div
              key={m.name}
              style={{
                display: 'grid',
                gridTemplateColumns: COLS,
                alignItems: 'baseline',
                padding: '26px 0',
                borderBottom: `1px solid ${COLORS.line}`,
                opacity: t,
                transform: `translateX(${(1 - t) * 16}px)`,
              }}
            >
              <span style={{ fontFamily: FONTS.body, fontSize: 26, color: COLORS.ink }}>{m.name}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 17, color: COLORS.dimmer }}>{m.model}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 24, color: COLORS.ok, fontWeight: 700, textAlign: 'right' }}>{m.cover}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 22, color: COLORS.dim, textAlign: 'right' }}>{m.ms}</span>
            </div>
          );
        })}

        {/* 一句话点题 */}
        <div
          style={{
            marginTop: 38,
            marginLeft: 300,
            paddingLeft: 26,
            borderLeft: `2px solid ${COLORS.accent}`,
            fontFamily: FONTS.body,
            fontSize: 25,
            lineHeight: 1.6,
            color: COLORS.dim,
            opacity: progress(frame, T(3.4), T(4.2)),
            maxWidth: 1000,
          }}
        >
          {COPY.s11.footnote}
        </div>
      </div>
    </AbsoluteFill>
  );
};
