/**
 * S03 局部推近（10–16s）
 *
 * 参考片功能：从整体砸到一个点，把数字钉在观众眼前。
 *
 * 连续的推近不能用「切两张图」糊过去，否则中间一定跳。
 * 这里用两层协同：
 *   全板图  宽度从 900 放大到 3900，中心从缺陷点挪到画面锚点（锚点不漂）
 *   特写图  同时从 1.45 倍收到 1.0，两图交叉溶解
 * 两层的锚点都锁在同一个板坐标上，所以视觉上是「一直往前推」，不是「换了一张图」。
 *
 * 版面分配：左 62% 给板图，右 38% 给数字 —— 数字不压在板图上，避免看不清。
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BoardShot } from '../components/BoardShot';
import { Counter } from '../components/Counter';
import { Meter } from '../components/Meter';
import { Tag } from '../components/Tag';
import { ASSETS, DEFECTS } from '../config/assets';
import { COPY } from '../config/copy';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { ease, progress, useTimeScale } from '../lib/anim';

/** 推近的落点：板图特写的中心与宽度 */
const ANCHOR = { x: 606, y: 512, w: 1096 };
/** 板图区右界：裁切与遮罩必须用同一个数，否则推近时会出现一条硬边 */
const MASK_W = 1240;

export const S03Zoom: React.FC<{ scale?: number }> = ({ scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // 幕内时间缩放：同一组件复用到不同时长的幕时，所有时间点整体乘 scale
  const T = useTimeScale(scale);

  const d = DEFECTS[0]; // DFM-S01 丝印压焊盘
  const full = ASSETS['board-defects'];
  const zoom = ASSETS['zoom-silk'];

  // 推近：1.0s 起，3.4s 到最深
  const t = ease.inOut(progress(frame, T(1.0), T(3.4)));

  // 全板层：宽度 880 → 3900，中心跟着缺陷点走，离开画面时正好被特写替换
  const W0 = 880;
  const W1 = 3900;
  const wFull = W0 + (W1 - W0) * t;
  const hFull = (wFull * full.h) / full.w;
  const cxFull = ANCHOR.x - (d.u - 0.5) * wFull;
  const cyFull = ANCHOR.y - (d.v - 0.5) * hFull + (1 - t) * 24;

  const opFull = 1 - progress(frame, T(2.55), T(3.45));
  const opZoom = progress(frame, T(2.45), T(3.45));
  // 特写层：从 1.35 收到 1.0，方向和推近一致
  const zoomScale = 1.35 - 0.35 * ease.out(progress(frame, T(2.45), T(4.1)));
  const zoomW = ANCHOR.w * zoomScale;

  const valStart = T(3.4);
  const meterStart = T(3.85);

  return (
    <AbsoluteFill>
      <Backdrop />

      {/* 全板层（推近中放大） */}
      {opFull > 0.001 ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: MASK_W,
            height: STAGE.height,
            overflow: 'hidden',
            opacity: opFull,
          }}
        >
          <BoardShot asset="board-defects" cx={cxFull} cy={cyFull} width={wFull} />
        </div>
      ) : null}

      {/* 特写层 */}
      {opZoom > 0.001 ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: MASK_W,
            height: STAGE.height,
            overflow: 'hidden',
            opacity: opZoom,
          }}
        >
          <BoardShot asset="zoom-silk" cx={ANCHOR.x} cy={ANCHOR.y} width={zoomW} opacity={0.97} shadow />
        </div>
      ) : null}

      {/* 右侧渐隐：只盖左半屏（0–1220），绝不能盖到右侧文字列 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: MASK_W,
          height: STAGE.height,
          zIndex: 20,
          background: `linear-gradient(to right, rgba(11,10,9,0) 70%, rgba(11,10,9,0.42) 84%, rgba(11,10,9,0.9) 93%, rgba(11,10,9,1) 97%, rgba(11,10,9,1) 100%)`,
          pointerEvents: 'none',
        }}
      />
    
      <Tag index="03 / 12" start={4} left={COPY.s03.kicker} />

      {/* 特写角标：贴着特写左上角 */}
      <div
        style={{
          position: 'absolute',
          left: ANCHOR.x - ANCHOR.w / 2,
          top: ANCHOR.y - (ANCHOR.w * zoom.h) / zoom.w / 2 - 34,
          fontFamily: FONTS.mono,
          fontSize: 16,
          letterSpacing: '0.16em',
          color: COLORS.dimmer,
          opacity: progress(frame, T(3.9), T(4.6)),
        }}
      >
        {COPY.s03.corner}
      </div>

      {/* 右侧：数值 + 依据 + 进度尺（独立一列，不压板图） */}
      <div style={{ position: 'absolute', left: 1250, top: 268, width: 470 }}>
        <div
          style={{
            fontFamily: FONTS.body,
            fontSize: 22,
            letterSpacing: '0.2em',
            color: COLORS.dimmer,
            marginBottom: 14,
            opacity: progress(frame, valStart, valStart + T(0.4)),
          }}
        >
          {COPY.s03.title}
        </div>

        <Counter to={Number(COPY.s03.value)} start={valStart} decimals={2} size={152} unit={COPY.s03.unit} color={COLORS.accent} />

        <div style={{ marginTop: 24, opacity: progress(frame, valStart + T(0.3), valStart + T(0.9)) }}>
          {COPY.s03.basis.map((b, i) => (
            <div key={i} style={{ fontFamily: FONTS.body, fontSize: 24, color: COLORS.dim, lineHeight: 1.62 }}>
              {b}
            </div>
          ))}
        </div>

        <div style={{ marginTop: 34, opacity: progress(frame, meterStart, meterStart + T(0.5)) }}>
          <Meter max={0.6} value={0.31} limit={0.15} start={meterStart} width={420} label="丝印到焊盘间距" failWhen="below" decimals={2} />
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          left: 1250,
          top: 800,
          width: 460,
          fontFamily: FONTS.body,
          fontSize: 23,
          lineHeight: 1.5,
          color: COLORS.dimmer,
          opacity: progress(frame, T(4.6), T(5.4)),
        }}
      >
        {COPY.s03.footnote}
      </div>
    </AbsoluteFill>
  );
};
