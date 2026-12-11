/**
 * 引线标注 —— 参考片最有辨识度的元素：细线从图形上的一点拉到右侧文字。
 *
 * 这里的线不做「凭空起线」：起点必须落在板图上的缺陷坐标，
 * 坐标由 config/assets.ts 里的归一化 u/v 换算而来，换算函数与 BoardShot 的尺寸保持同步。
 */
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS } from '../config/theme';
import { ease, progress } from '../lib/anim';

export type CalloutSpec = {
  /** 编号，落在锚点上的圆形徽标 */
  n: string;
  /** 锚点（屏幕坐标） */
  anchor: { x: number; y: number };
  /** 文字块左上角（屏幕坐标） */
  label: { x: number; y: number };
  /** 小标题 */
  head: string;
  /** 数值 */
  value: string;
  /** 单位 */
  unit?: string;
  /** 依据行 */
  basis: string;
  /** 起始帧 */
  start: number;
};

const badge = 34;

export const Callout: React.FC<CalloutSpec> = ({ n, anchor, label, head, value, unit, basis, start }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const tLine = ease.out(progress(frame, start, start + 0.55 * fps));
  const tBadge = ease.out(progress(frame, start, start + 0.34 * fps));
  const tText = progress(frame, start + 0.3 * fps, start + (0.3 + 0.5) * fps);

  // 折线：锚点 → 水平到标注左侧 → 再一小段平线进标注
  const elbowX = label.x - 34;
  const d = `M ${anchor.x} ${anchor.y} L ${elbowX} ${label.y + 18} L ${label.x - 8} ${label.y + 18}`;

  return (
    <>
      <svg
        width={1920}
        height={1080}
        style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}
      >
        <path
          d={d}
          fill="none"
          stroke={COLORS.dim}
          strokeWidth={1.6}
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1 - tLine}
          opacity={0.85}
        />
      </svg>

      {/* 编号徽标：直接钉在锚点上，读者自己把编号和标注对上 */}
      <div
        style={{
          position: 'absolute',
          left: anchor.x - badge / 2,
          top: anchor.y - badge / 2,
          width: badge,
          height: badge,
          borderRadius: '50%',
          background: COLORS.accent,
          color: '#0B0A09',
          display: 'grid',
          placeItems: 'center',
          fontFamily: FONTS.mono,
          fontSize: 17,
          fontWeight: 700,
          opacity: tBadge,
          transform: `scale(${0.6 + 0.4 * tBadge})`,
          boxShadow: '0 0 0 5px rgba(226,84,58,0.16)',
        }}
      >
        {n}
      </div>

      <div style={{ position: 'absolute', left: label.x, top: label.y, opacity: tText, transform: `translateX(${(1 - ease.out(tText)) * -10}px)` }}>
        <div style={{ fontFamily: FONTS.body, fontSize: 19, letterSpacing: '0.18em', color: COLORS.dim, marginBottom: 6, fontWeight: 500 }}>
          {head}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontFamily: FONTS.mono, fontSize: 40, fontWeight: 700, color: COLORS.ink, letterSpacing: '-0.02em' }}>
            {value}
          </span>
          {unit ? <span style={{ fontFamily: FONTS.body, fontSize: 20, color: COLORS.dimmer, fontWeight: 600 }}>{unit}</span> : null}
        </div>
        <div style={{ fontFamily: FONTS.mono, fontSize: 16, color: COLORS.dimmer, marginTop: 8 }}>{basis}</div>
      </div>
    </>
  );
};

/**
 * 把板图上的归一化坐标换算成屏幕坐标。
 * 必须和 BoardShot 用同一套尺寸：width 是显示宽度，素材按 contain 铺满，
 * 所以真实绘制区可能比 width 窄（受容器高度限制），这里按宽高比还原。
 */
export function toScreen(
  assetU: number,
  assetV: number,
  shot: { cx: number; cy: number; width: number; assetW: number; assetH: number }
): { x: number; y: number } {
  const h = (shot.width * shot.assetH) / shot.assetW;
  return {
    x: shot.cx - shot.width / 2 + assetU * shot.width,
    y: shot.cy - h / 2 + assetV * h,
  };
}
