/**
 * S07 只改了 5 行（60–80s）
 *
 * 参考片功能：把「我说我改了什么」变成「你看，就这 5 行」。
 *
 * 这一幕是整个片子里最抗质疑的一段：五条改动逐行落下，每条都带
 * 规则 / 图元 id / 字段 / 母本值 → 首版值。观众可以拿着表去 git diff 核对。
 *
 * 技术点：
 *   - 表格是 DOM 网格，不是图片 —— 任何一行都能被搜索/复制；
 *   - 行入场 0.55s 间隔，5 行正好在 3 秒内读完；
 *   - 左侧留一个「9360 行」的对照数字，让 5/9360 的比例被看见。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

/** 母本总行数，与 docs/16 一致（wc -l 少一行是因为末行无换行） */
const TOTAL_LINES = 9360;

export const S07FiveLines: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const T = useTimeScale(scale);

  const rows = COPY.s07.rows;
  const headIn = progress(frame, T(0.15), T(0.7));
  const footIn = progress(frame, T(3.6), T(4.4));

  // 左侧「9360」和被圈出的 5：数字先落，再从中"取出" 5 行
  const bigIn = ease.out(progress(frame, T(0.2), T(1.0)));

  return (
    <AbsoluteFill>
      <Backdrop />
      <Tag index="07 / 12" start={4} left={COPY.s07.kicker} />

      {/* 左：总量 vs 改动量 */}
      <div style={{ position: 'absolute', left: STAGE.padX, top: 246, width: 420 }}>
        <div style={{ fontFamily: FONTS.body, fontSize: 20, letterSpacing: '0.2em', color: COLORS.dimmer, opacity: bigIn }}>
          母本总行数
        </div>
        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: 132,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            color: COLORS.ink,
            lineHeight: 1,
            marginTop: 6,
            opacity: bigIn,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {TOTAL_LINES}
        </div>
        <div style={{ marginTop: 34, display: 'flex', alignItems: 'baseline', gap: 16 }}>
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: 96,
              fontWeight: 800,
              color: COLORS.accent,
              lineHeight: 1,
              opacity: ease.out(progress(frame, T(1.1), T(1.7))),
            }}
          >
            5
          </span>
          <span style={{ fontFamily: FONTS.body, fontSize: 26, color: COLORS.dim, opacity: progress(frame, T(1.1), T(1.7)) }}>
            行
          </span>
        </div>
        <div style={{ marginTop: 16, fontFamily: FONTS.mono, fontSize: 18, color: COLORS.dimmer, opacity: progress(frame, T(1.5), T(2.1)) }}>
          0.053%
        </div>

        <div
          style={{
            marginTop: 54,
            fontFamily: FONTS.display,
            fontSize: 52,
            fontWeight: 800,
            lineHeight: 1.2,
            letterSpacing: '-0.02em',
            color: COLORS.ink,
            opacity: ease.out(progress(frame, T(2.0), T(2.8))),
          }}
        >
          {COPY.s07.title.split('|').map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      </div>

      {/* 右：五行改动表 */}
      <div style={{ position: 'absolute', left: 640, top: 238, width: 1140 }}>
        {/* 表头 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '170px 250px 130px 170px 1fr',
            gap: 0,
            paddingBottom: 12,
            borderBottom: `1px solid ${COLORS.dimmer}`,
            opacity: headIn,
          }}
        >
          {['规则', '图元 id', '类型', '字段', '母本 → AI 首版'].map((h, i) => (
            <span
              key={h}
              style={{
                fontFamily: FONTS.body,
                fontSize: 16,
                letterSpacing: '0.16em',
                color: COLORS.dimmer,
                textAlign: i >= 3 ? 'left' : 'left',
              }}
            >
              {h}
            </span>
          ))}
        </div>

        {rows.map((r, i) => {
          const s = T(0.5 + i * 0.55);
          const t = ease.out(progress(frame, s, s + T(0.5)));
          return (
            <div
              key={r.rule}
              style={{
                display: 'grid',
                gridTemplateColumns: '170px 250px 130px 170px 1fr',
                alignItems: 'baseline',
                padding: '30px 0',
                borderBottom: `1px solid ${COLORS.line}`,
                opacity: t,
                transform: `translateX(${(1 - t) * 18}px)`,
              }}
            >
              <span style={{ fontFamily: FONTS.mono, fontSize: 20, color: COLORS.accent, fontWeight: 700 }}>{r.rule}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 17, color: COLORS.dim }}>{r.id}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 15, color: COLORS.dimmer, letterSpacing: '0.08em' }}>{r.kind}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 19, color: COLORS.ink }}>{r.field}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 19, color: COLORS.dim }}>
                {r.from}
                <span style={{ color: COLORS.dimmer, margin: '0 10px' }}>→</span>
                <span style={{ color: COLORS.ink, fontWeight: 700 }}>{r.to}</span>
              </span>
            </div>
          );
        })}

        <div
          style={{
            marginTop: 34,
            fontFamily: FONTS.body,
            fontSize: 21,
            lineHeight: 1.62,
            color: COLORS.dimmer,
            opacity: footIn,
            maxWidth: 1080,
          }}
        >
          {COPY.s07.footnote}
        </div>
      </div>
    </AbsoluteFill>
  );
};
