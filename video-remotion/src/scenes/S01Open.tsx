/**
 * S01 开场（0–4s）
 *
 * 参考片开场功能：先用一句反问把问题砸下来，主体图形缓慢推近，标题逐字落下。
 * 这里不做花活：一块真板 + 两行字 + 三条事实，4 秒讲完。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BoardShot } from '../components/BoardShot';
import { Kinetic } from '../components/Kinetic';
import { Tag } from '../components/Tag';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress } from '../lib/anim';

export const S01Open: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // 板图：从 0.94 推到 1.06，同时极缓上移 —— 参考片的推近是「几乎察觉不到」的速度
  const push = ease.inOut(progress(frame, 0, 4 * fps));
  const boardW = 1080 * (0.94 + 0.12 * push);
  const boardY = 516 - 30 * push;
  const boardOpacity = progress(frame, 0, 0.6 * fps);

  // 标题在 0.25s 后才开始落字，给板图一点「先出现」的呼吸
  const titleStart = 0.25 * fps;

  const factsIn = progress(frame, 1.5 * fps, 2.35 * fps);

  return (
    <AbsoluteFill>
      <Backdrop />

      {/* 板图压在右下，把左下留给标题 */}
      <BoardShot asset="board-full" cx={1352} cy={boardY} width={boardW} opacity={boardOpacity * 0.96} shadow />

      <Tag index="01 / 06" start={6} left="dfm-guard" />

      <div style={{ position: 'absolute', left: STAGE.padX, top: 292 }}>
        <div
          style={{
            width: 88 * ease.out(progress(frame, 0, 0.5 * fps)),
            height: 3,
            background: COLORS.accent,
            marginBottom: 34,
          }}
        />
        <Kinetic text={COPY.s01.title} start={titleStart} size={132} stagger={0.038} per={0.5} lineHeight={1.06} />

        {/* 三条事实：竖线分隔，等宽数字 */}
        <div style={{ display: 'flex', gap: 54, marginTop: 62, opacity: factsIn, transform: `translateY(${(1 - factsIn) * 14}px)` }}>
          {COPY.s01.facts.map((f, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
              <span style={{ fontFamily: FONTS.body, fontSize: 19, color: COLORS.dimmer, letterSpacing: '0.1em' }}>{f.k}</span>
              <span style={{ fontFamily: FONTS.mono, fontSize: 30, color: COLORS.ink, fontWeight: 700 }}>{f.v}</span>
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: 26,
            fontFamily: FONTS.body,
            fontSize: 22,
            color: COLORS.dimmer,
            opacity: progress(frame, 2.5 * fps, 3.2 * fps),
          }}
        >
          {COPY.s01.footnote}
        </div>
      </div>
    </AbsoluteFill>
  );
};
