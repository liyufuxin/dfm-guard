/**
 * S02 层分解（4–10s）
 *
 * 参考片功能：把一个整体拆开看内部 —— 靠「同一主体的多份副本沿轴向拉开」实现。
 * 这里把同一块板的三层（顶层铜 / 底层铜 / 丝印）用 CSS 3D 透视拉开，
 * 每层带独立视差位移，右侧标签依次亮起。
 *
 * 技术点：
 *   - 透视用 perspective + rotateY，不用 Three.js（这不是立体场景，只是平面分层）；
 *   - 三层共用同一个 cx，靠 dy 拉开，保证「同一块板」的错觉；
 *   - 分离完成后底板补回一层暗影，让堆叠有前后关系。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BoardShot } from '../components/BoardShot';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

export const S02Layers: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // 幕内时间缩放：同一组件复用到不同时长的幕时，所有时间点整体乘 scale
  const T = useTimeScale(scale);

  // 0–0.9s：整板进场（此时三层完全重合，看不出是三张图）
  const enter = ease.out(progress(frame, 0, T(0.9)));
  // 1.1–3.2s：三层沿 Y 拉开，同时轻微转一点角度让层次显形
  const split = ease.inOut(progress(frame, T(1.1), T(3.2)));
  // 3.4s 后：整体轻微上浮，给下面留字幕位
  const drift = ease.inOut(progress(frame, T(3.4), T(6)));

  const baseW = 724;
  const cx = 700;
  const cy = 402 - drift * 26 + (1 - enter) * 40;

  // 三层：0 = 顶层铜（上），1 = 底层铜（中），2 = 丝印（下）
  const gaps = [-138, 0, 138];
  const layers = COPY.s02.layers;

  return (
    <AbsoluteFill>
      <Backdrop />

      {/* 三层叠放：从重合到拉开 */}
      {layers.map((l, i) => {
        const dy = gaps[i] * split;
        // 拉开后每层往两侧微移，形成轻微扇形，透视更明显
        const dx = (i - 1) * 26 * split;
        const rotY = (i - 1) * 4 * split;
        // 层入场：0.3 / 0.5 / 0.7 秒依次出现，避免同时闪
        const op = progress(frame, (0.3 + i * 0.16) * fps, (0.65 + i * 0.16) * fps);
        const z = 3 - i;
        return (
          <div key={l.key} style={{ position: 'absolute', inset: 0, zIndex: z }}>
            <BoardShot
              asset={l.key}
              cx={cx}
              cy={cy}
              width={baseW}
              dx={dx}
              dy={dy}
              rotateY={rotY}
              opacity={op * (i === 1 ? 0.98 : 0.9)}
              shadow={split > 0.2}
            />
          </div>
        );
      })}

      {/* 右侧标签列：自下而上依次亮起，对应三层的顺序 */}
      <div style={{ position: 'absolute', left: 1160, top: 250, width: 480 }}>
        {layers.map((l, i) => {
          const s = (2.0 + i * 0.42) * fps;
          const t = ease.out(progress(frame, s, s + T(0.6)));
          const active = i === 2;
          const tone = l.tone === 'accent' ? COLORS.accent : l.tone === 'info' ? COLORS.info : COLORS.dim;
          return (
            <div
              key={l.key}
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 18,
                padding: '24px 0',
                borderBottom: `1px solid ${COLORS.line}`,
                opacity: t,
                transform: `translateX(${(1 - t) * 22}px)`,
              }}
            >
              <span style={{ width: 4, height: active ? 44 : 28, background: tone, borderRadius: 2, transition: 'none' }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: FONTS.body, fontSize: 34, fontWeight: 700, color: COLORS.ink, letterSpacing: '-0.01em' }}>
                  {l.label}
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 20, color: COLORS.dimmer, marginTop: 8 }}>{l.count}</div>
              </div>
            </div>
          );
        })}
      </div>

      <Tag index="02 / 12" start={6} left={COPY.s02.kicker} />

      {/* 幕标题放左下，和右上标签形成对角 */}
      <div style={{ position: 'absolute', left: STAGE.padX, bottom: 96 }}>
        <div
          style={{
            fontFamily: FONTS.display,
            fontSize: 62,
            fontWeight: 800,
            lineHeight: 1.16,
            letterSpacing: '-0.02em',
            color: COLORS.ink,
            opacity: ease.out(progress(frame, T(3.55), T(4.3))),
            transform: `translateY(${(1 - ease.out(progress(frame, T(3.55), T(4.3)))) * 16}px)`,
          }}
        >
          {COPY.s02.title.split('|').map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
        <div
          style={{
            marginTop: 16,
            fontFamily: FONTS.body,
            fontSize: 22,
            color: COLORS.dimmer,
            opacity: progress(frame, T(4.4), T(5.2)),
          }}
        >
          {COPY.s02.footnote}
        </div>
      </div>
    </AbsoluteFill>
  );
};
