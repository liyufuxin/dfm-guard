/**
 * S06 换一块板（29–35s）
 *
 * 这一幕回答最容易被质疑的一句：「你这不就是拿自己的板子演自己的工具吗？」
 *
 * 做法：把板子换成 GitHub 上一个 MIT 开源工程的 4 层板，在上面改 2 行（线宽、钻孔），
 * 再把真实 CLI 输出摆出来。画面上的每个数字都来自 `check` 与 `compare`，没有一个是估的。
 *
 * 技术点：
 *   - 左右两块板图做硬切对比（原版 → 植入版），只在植入版上打红圈；
 *   - 两处改动逐行落下，和红圈编号对应；
 *   - 底部 compare 行用真实的 REGRESSED，不做动画夸张。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BoardShot } from '../components/BoardShot';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

export const S06OtherBoard: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // 幕内时间缩放：同一组件复用到不同时长的幕时，所有时间点整体乘 scale
  const T = useTimeScale(scale);

  // 0–1.0s 原版 → 1.0s 硬切到植入版（参考片里「同一位置换状态」就是这么切的）
  const CUT = 1.0;
  const shown = frame >= CUT * fps ? 'ext-iot-defects' : 'ext-iot';
  const cutFlash = progress(frame, CUT * fps, CUT * fps + 6); // 硬切后 100ms 内把红圈点出来

  const boardW = 1000;
  const boardCx = 620;
  const boardCy = 470;

  const provIn = progress(frame, T(0.1), T(0.7));
  const editStart = (CUT + 0.35) * fps;

  return (
    <AbsoluteFill>
      <Backdrop />

      <div style={{ position: 'absolute', inset: 0 }}>
        <BoardShot asset={shown as 'ext-iot' | 'ext-iot-defects'} cx={boardCx} cy={boardCy} width={boardW} opacity={0.95} shadow />
      </div>

      <Tag index="06 / 12" start={4} left={COPY.s06.kicker} />

      {/* 右上：来源说明 —— 这一幕最关键的信息，必须最早出现 */}
      <div
        style={{
          position: 'absolute',
          right: STAGE.padX,
          top: 196,
          textAlign: 'right',
          opacity: provIn,
          transform: `translateY(${(1 - ease.out(provIn)) * 14}px)`,
        }}
      >
        {COPY.s06.prov.map((p, i) => (
          <div key={i} style={{ marginBottom: 14 }}>
            <span style={{ fontFamily: FONTS.body, fontSize: 18, color: COLORS.dimmer, letterSpacing: '0.1em', marginRight: 14 }}>
              {p.k}
            </span>
            <span style={{ fontFamily: FONTS.mono, fontSize: 24, color: COLORS.ink, fontWeight: 700 }}>{p.v}</span>
          </div>
        ))}
      </div>

      {/* 右中：两处植入，与红圈编号一一对应 */}
      <div style={{ position: 'absolute', right: STAGE.padX, top: 396, width: 620 }}>
        {COPY.s06.edits.map((e, i) => {
          const s = editStart + i * T(0.42);
          const t = ease.out(progress(frame, s, s + T(0.5)));
          return (
            <div
              key={e.rule}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                justifyContent: 'flex-end',
                padding: '18px 0',
                borderTop: `1px solid ${COLORS.line}`,
                opacity: t,
                transform: `translateX(${(1 - t) * 20}px)`,
              }}
            >
              <span style={{ fontFamily: FONTS.mono, fontSize: 18, color: COLORS.dimmer }}>{e.at}</span>
              <span style={{ fontFamily: FONTS.body, fontSize: 26, color: COLORS.ink, fontWeight: 600 }}>{e.what}</span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 17,
                  fontWeight: 700,
                  color: COLORS.accent,
                  border: `1.4px solid ${COLORS.accent}`,
                  borderRadius: 3,
                  padding: '2px 7px',
                }}
              >
                {e.rule}
              </span>
            </div>
          );
        })}
        <div style={{ borderTop: `1px solid ${COLORS.line}` }} />
      </div>

      {/* 右下：compare 真实输出 */}
      <div
        style={{
          position: 'absolute',
          right: STAGE.padX,
          top: 596,
          width: 620,
          textAlign: 'right',
          opacity: progress(frame, editStart + T(0.9), editStart + T(1.5)),
        }}
      >
        <div style={{ fontFamily: FONTS.mono, fontSize: 27, color: COLORS.dim, letterSpacing: '0.02em' }}>
          {COPY.s06.compare.from}
          <span style={{ color: COLORS.dimmer, margin: '0 14px' }}>→</span>
          <span style={{ color: COLORS.accent, fontWeight: 700 }}>{COPY.s06.compare.to}</span>
        </div>
        <div style={{ marginTop: 10, fontFamily: FONTS.mono, fontSize: 21, color: COLORS.accent, letterSpacing: '0.12em' }}>
          {COPY.s06.compare.verdict} · +{COPY.s06.compare.added} / −{COPY.s06.compare.removed}
        </div>
      </div>

      {/* 字幕 */}
      <div style={{ position: 'absolute', left: STAGE.padX, bottom: 96 }}>
        <div
          style={{
            width: 84 * ease.out(progress(frame, T(0.2), T(0.7))),
            height: 3,
            background: COLORS.accent,
            marginBottom: 20,
          }}
        />
        <div
          style={{
            fontFamily: FONTS.display,
            fontSize: 60,
            fontWeight: 800,
            lineHeight: 1.18,
            letterSpacing: '-0.02em',
            color: COLORS.ink,
            opacity: ease.out(progress(frame, T(0.3), T(0.95))),
            transform: `translateY(${(1 - ease.out(progress(frame, T(0.3), T(0.95)))) * 16}px)`,
          }}
        >
          {COPY.s06.title.split('|').map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
        <div
          style={{
            marginTop: 14,
            fontFamily: FONTS.body,
            fontSize: 22,
            color: COLORS.dimmer,
            opacity: progress(frame, (CUT + 1.6) * fps, (CUT + 2.2) * fps),
          }}
        >
          {COPY.s06.footnote}
        </div>
      </div>

      {/* 硬切瞬间的一层极短压暗，让「换状态」被看见但不做成花式转场 */}
      <AbsoluteFill
        style={{
          background: COLORS.bg,
          opacity: cutFlash > 0 && cutFlash < 1 ? 0.34 * (1 - cutFlash) : 0,
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
