/**
 * S10 每条阈值都能查出处（122–140s）
 *
 * 参考片功能：把「凭什么这么定」这件事拆成可核对的层级 —— 不是一句「按工艺要求」糊过去。
 *
 * 结构：左边三档置信度各一个大数字（12 / 2 / 1），右边抽一条规则
 * （DFM-W01 最小线宽）展开看依据、条款、来源文档。
 *
 * 技术点：三档数字用 Counter 各自滚，颜色区分「能核 / 要买 / 我假设」；
 * 右下的样例卡是 DOM，字段级对齐，方便以后加更多规则时直接扩。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Counter } from '../components/Counter';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

const tierColor = (c: string) => (c === 'ok' ? COLORS.ok : c === 'warn' ? COLORS.warn : COLORS.info);

export const S10Sources: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const T = useTimeScale(scale);

  const tiers = COPY.s10.tiers;
  const sample = COPY.s10.sample;
  const sampleIn = progress(frame, T(2.6), T(3.4));

  return (
    <AbsoluteFill>
      <Backdrop />
      <Tag index="10 / 12" start={4} left={COPY.s10.kicker} />

      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          top: 174,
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
        {COPY.s10.title.split('|').map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>

      {/* 三档 */}
      <div style={{ position: 'absolute', left: STAGE.padX, top: 386, width: 780 }}>
        {tiers.map((tier, i) => {
          const s = T(0.7 + i * 0.55);
          const t = ease.out(progress(frame, s, s + T(0.5)));
          const c = tierColor(tier.color);
          return (
            <div
              key={tier.key}
              style={{
                display: 'grid',
                gridTemplateColumns: '190px 1fr',
                alignItems: 'center',
                padding: '34px 0',
                borderTop: `1px solid ${COLORS.line}`,
                opacity: t,
                transform: `translateX(${(1 - t) * -16}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <Counter to={tier.count} start={s} size={82} color={c} weight={800} decimals={0} />
                <span style={{ fontFamily: FONTS.mono, fontSize: 18, color: COLORS.dimmer }}>条</span>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 17,
                      fontWeight: 700,
                      color: c,
                      border: `1.3px solid ${c}`,
                      borderRadius: 3,
                      padding: '2px 9px',
                      letterSpacing: '0.08em',
                    }}
                  >
                    {tier.key}
                  </span>
                  <span style={{ fontFamily: FONTS.body, fontSize: 30, fontWeight: 700, color: COLORS.ink }}>{tier.label}</span>
                </div>
                <div style={{ marginTop: 8, fontFamily: FONTS.body, fontSize: 20, color: COLORS.dimmer }}>{tier.note}</div>
              </div>
            </div>
          );
        })}
        <div style={{ borderTop: `1px solid ${COLORS.line}` }} />
        <div
          style={{
            marginTop: 22,
            fontFamily: FONTS.mono,
            fontSize: 20,
            color: COLORS.dim,
            opacity: progress(frame, T(2.4), T(3.0)),
          }}
        >
          共 {COPY.s10.total} 条 · 加起来正好是全部分布
        </div>
      </div>

      {/* 右侧样例卡：抽一条规则展开 */}
      <div
        style={{
          position: 'absolute',
          left: 1080,
          top: 386,
          width: 710,
          padding: '30px 34px 34px',
          background: COLORS.bgRaised,
          border: `1px solid ${COLORS.line}`,
          borderRadius: 8,
          opacity: sampleIn,
          transform: `translateY(${(1 - ease.out(sampleIn)) * 18}px)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontFamily: FONTS.mono, fontSize: 24, fontWeight: 700, color: COLORS.accent }}>{sample.rule}</span>
          <span style={{ fontFamily: FONTS.mono, fontSize: 15, color: COLORS.dimmer, letterSpacing: '0.14em' }}>rule --id</span>
        </div>

        <div style={{ marginTop: 20, fontFamily: FONTS.body, fontSize: 26, fontWeight: 700, color: COLORS.ink }}>
          {sample.clause}
        </div>

        <div style={{ marginTop: 18, fontFamily: FONTS.body, fontSize: 21, lineHeight: 1.66, color: COLORS.dim }}>
          {sample.basis}
        </div>

        <div style={{ marginTop: 26, paddingTop: 22, borderTop: `1px solid ${COLORS.line}` }}>
          <div style={{ fontFamily: FONTS.body, fontSize: 16, letterSpacing: '0.16em', color: COLORS.dimmer }}>来源文档</div>
          <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 6, height: 6, borderRadius: 3, background: COLORS.ok }} />
            <span style={{ fontFamily: FONTS.body, fontSize: 23, color: COLORS.ink }}>{sample.doc}</span>
            <span style={{ fontFamily: FONTS.mono, fontSize: 16, color: COLORS.dimmer, marginLeft: 6 }}>doc</span>
          </div>
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          left: STAGE.padX,
          bottom: 82,
          fontFamily: FONTS.body,
          fontSize: 22,
          color: COLORS.dimmer,
          opacity: progress(frame, T(4.4), T(5.2)),
        }}
      >
        {COPY.s10.footnote}
      </div>
    </AbsoluteFill>
  );
};
