/**
 * S05 代码转场 + 复杂镜头（21–28s）
 *
 * 参考片功能：先用一条真命令把「这不是 PPT」这件事坐实，再硬切到图形证据。
 *
 * 结构：
 *   0.0–3.3s  终端逐字打出 check 命令与三行输出 → 退出码 1
 *   3.3s      硬切（不做过渡，参考片 168 个切点绝大部分都是硬切）
 *   3.3–7.0s  板图 + 两条引线标注 + 编号徽标
 *
 * 引线锚点用的是缺陷在板图上的真实归一化坐标（config/assets.ts 里的 u/v），
 * 不是目测摆的，所以缩放到任何尺寸都不会偏。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BoardShot } from '../components/BoardShot';
import { Callout, toScreen } from '../components/Callout';
import { Tag } from '../components/Tag';
import { Terminal } from '../components/Terminal';
import { ASSETS, DEFECTS } from '../config/assets';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

const CUT = 4.0; // 硬切时刻（秒）

export const S05Code: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // 幕内时间缩放：同一组件复用到不同时长的幕时，所有时间点整体乘 scale
  const T = useTimeScale(scale);
  const cutFrame = CUT * fps;

  const before = frame < cutFrame;

  // ---- 终止符段 ----
  const termLines = [
    { text: COPY.s05.command, kind: 'cmd' as const, delay: 0.15 },
    ...COPY.s05.output.map((t, i) => ({ text: t, kind: 'out' as const, delay: 1.35 + i * 0.36 })),
    { text: `  $ echo $? → ${COPY.s05.exitCode}`, kind: 'warn' as const, delay: 2.3 },
  ];

  // ---- 引线段 ----
  const boardW = 1180;
  const boardCx = 706;
  const boardCy = 496;
  // 硬切不给淡入 —— 但要保证切过来那一帧板图就已经在，否则会有 1–2 帧纯黑
  const shotIn = progress(frame, cutFrame - 1, cutFrame);
  // 切过来后极缓慢收一分，避免「死画面」
  const settle = 1.03 - 0.03 * ease.out(progress(frame, cutFrame, cutFrame + T(3.4)));

  const fullA = ASSETS['board-defects'];
  const screen = (dIndex: number) => {
    const d = DEFECTS[dIndex];
    return toScreen(d.u, d.v, { cx: boardCx, cy: boardCy, width: boardW, assetW: fullA.w, assetH: fullA.h });
  };

  const p1 = screen(1); // DFM-V02 过孔环
  const p2 = screen(0); // DFM-S01 丝印压焊盘

  return (
    <AbsoluteFill>
      <Backdrop />

      {before ? (
        <>
          <Tag index="05 / 12" start={4} left={COPY.s05.kicker} />
          <Terminal
            lines={termLines}
            start={T(0.15)}
            x={260}
            y={330}
            width={1400}
            fontSize={28}
            cps={64}
            title="dfm-guard · 本地运行，不联网"
          />
          <div
            style={{
              position: 'absolute',
              left: 260,
              top: 760,
              fontFamily: FONTS.body,
              fontSize: 22,
              color: COLORS.dimmer,
              opacity: progress(frame, T(2.75), T(3.05)),
            }}
          >
            {COPY.s05.footnote}
          </div>
        </>
      ) : (
        <>
          <div style={{ position: 'absolute', inset: 0, opacity: shotIn }}>
            <BoardShot asset="board-defects" cx={boardCx} cy={boardCy} width={boardW * settle} opacity={0.96} shadow />
          </div>

          {COPY.s05.calls.map((c, i) => {
            const a = i === 0 ? p1 : p2;
            return (
              <Callout
                key={c.n}
                n={c.n}
                anchor={{ x: a.x, y: a.y }}
                label={{ x: 1382, y: i === 0 ? 400 : 632 }}
                head={c.head}
                value={c.value}
                unit={c.unit}
                basis={c.basis}
                start={cutFrame + (0.35 + i * 0.45) * fps}
              />
            );
          })}

          <Tag index="05 / 12" start={Math.round(cutFrame)} left="同一条命令，图上说话" />
        </>
      )}
    </AbsoluteFill>
  );
};
