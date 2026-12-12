/**
 * S12 一键复现 + 边界 + 收束（156–180s）
 *
 * 参考片的收尾通常是：一个动作 → 一组数字 → 一句立场。
 * 这里照这个顺序：
 *   0–7s    一条命令 + 四个数字（3 案例 / 9 报告 / 2.4s / 0 依赖）
 *   7–15s   边界清单（做到 2 条、没做到 4 条，用不同颜色区分）
 *   15–24s  片名 + 一句「不问谁说的，问源文件」
 *
 * 技术点：
 *   - 边界清单里「没做到」的用暗色 + 破折号打头，「做到」的用绿点，一眼能分；
 *   - 收束段背景压暗，只留片名，不给任何装饰。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Counter } from '../components/Counter';
import { Tag } from '../components/Tag';
import { Terminal } from '../components/Terminal';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

/** 三段的起始秒（相对本幕） */
const SEG = { run: 0, limits: 7.2, sign: 15.2 };

export const S12Reproduce: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const T = useTimeScale(scale);

  const c = COPY.s12;
  const runOut = progress(frame, T(SEG.limits - 0.4), T(SEG.limits));
  const limitsIn = progress(frame, T(SEG.limits), T(SEG.limits + 0.6));
  const signIn = ease.out(progress(frame, T(SEG.sign), T(SEG.sign + 0.9)));
  const limitsOut = progress(frame, T(SEG.sign - 0.3), T(SEG.sign));

  return (
    <AbsoluteFill>
      <Backdrop />

      {/* ── 第一段：一条命令 + 四个数字 ── */}
      {frame < T(SEG.limits) ? (
        <>
          <Tag index="12 / 12" start={4} left={c.kicker} />
          <Terminal
            lines={[{ text: c.command, kind: 'cmd' as const, delay: 0.2 }]}
            start={T(0.2)}
            x={STAGE.padX}
            y={318}
            width={1320}
            fontSize={34}
            cps={40}
            title="任何人、任何机器、不联网"
          />

          <div style={{ position: 'absolute', left: STAGE.padX, top: 548, opacity: 1 - runOut }}>
            <div style={{ display: 'flex', gap: 132, marginTop: 46 }}>
              {c.stats.map((st, i) => {
                const s = T(0.9 + i * 0.28);
                return (
                  <div key={st.k}>
                    <div style={{ fontFamily: FONTS.body, fontSize: 18, letterSpacing: '0.18em', color: COLORS.dimmer }}>
                      {st.k}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <Counter to={Number(st.v)} start={s} size={108} decimals={st.v.includes('.') ? 1 : 0} color={COLORS.ink} weight={800} />
                    </div>
                    <div style={{ marginTop: 2, fontFamily: FONTS.body, fontSize: 17, color: COLORS.dimmer }}>{st.note}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}

      {/* ── 第二段：边界清单 ── */}
      {frame >= T(SEG.limits) && frame < T(SEG.sign) ? (
        <>
          <Tag index="12 / 12" start={4} left="边界" />
          <div
            style={{
              position: 'absolute',
              left: STAGE.padX,
              top: 192,
              fontFamily: FONTS.display,
              fontSize: 62,
              fontWeight: 800,
              color: COLORS.ink,
              letterSpacing: '-0.02em',
              opacity: limitsIn * (1 - limitsOut),
            }}
          >
            必须说没做到什么
          </div>

          <div style={{ position: 'absolute', left: STAGE.padX, top: 330, width: 1500, opacity: limitsIn * (1 - limitsOut) }}>
            {c.limits.map((l, i) => {
              const s = T(SEG.limits + 0.3 + i * 0.34);
              const t = ease.out(progress(frame, s, s + T(0.45)));
              return (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 20,
                    padding: '22px 0',
                    borderBottom: `1px solid ${COLORS.line}`,
                    opacity: t,
                    transform: `translateX(${(1 - t) * 14}px)`,
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      background: l.ok ? COLORS.ok : COLORS.faint,
                      display: 'inline-block',
                      transform: 'translateY(-2px)',
                    }}
                  />
                  <span
                    style={{
                      fontFamily: FONTS.body,
                      fontSize: 27,
                      lineHeight: 1.5,
                      color: l.ok ? COLORS.ink : COLORS.dimmer,
                    }}
                  >
                    {l.text}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      {/* ── 第三段：收束 ── */}
      {frame >= T(SEG.sign) ? (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', opacity: signIn }}>
            <div
              style={{
                fontFamily: FONTS.body,
                fontSize: 23,
                letterSpacing: '0.14em',
                color: COLORS.dimmer,
                marginBottom: 26,
              }}
            >
              {c.signFoot}
            </div>
            <div
              style={{
                fontFamily: FONTS.display,
                fontSize: 168,
                fontWeight: 800,
                letterSpacing: '-0.03em',
                lineHeight: 1,
                color: COLORS.ink,
              }}
            >
              {c.sign.split('-')[0]}
              <span style={{ color: COLORS.accent }}>-</span>
              {c.sign.split('-')[1]}
            </div>
            <div
              style={{
                marginTop: 40,
                height: 3,
                width: 132 * signIn,
                background: COLORS.accent,
                margin: '40px auto 0',
                opacity: 0.85,
              }}
            />
            <div
              style={{
                marginTop: 34,
                fontFamily: FONTS.body,
                fontSize: 36,
                color: COLORS.dim,
                letterSpacing: '0.02em',
                opacity: progress(frame, T(SEG.sign + 0.7), T(SEG.sign + 1.5)),
              }}
            >
              {c.signSub}
            </div>
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
