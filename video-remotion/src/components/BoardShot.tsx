/**
 * 板图镜头 —— 所有推近/拉远/平移/滚动/透视都在这里算，Scene 只给参数。
 *
 * 三条硬规矩：
 *   1. 不拉伸：宽高按素材原始比例算，只改 scale，不改 width/height 比例；
 *   2. 不模糊：SVG 缩放不设上限，remotion 的 Img 会按最终尺寸重绘；
 *   3. 可换素材：素材路径全部走 config/assets.ts，这里不出现文件名。
 */
import React from 'react';
import { Img } from 'remotion';
import { ASSETS, AssetKey, assetSrc } from '../config/assets';
import { COLORS } from '../config/theme';

type Props = {
  asset: AssetKey;
  /** 画面中心坐标 */
  cx: number;
  cy: number;
  /** 显示宽度（px），高度按比例自动算 */
  width: number;
  /** 不透明度 */
  opacity?: number;
  /** 绕 Y 轴的透视角度，做「层分离」时用 */
  rotateY?: number;
  rotateX?: number;
  /** 绕 Z 轴轻微旋转 */
  rotate?: number;
  /** 位移（做视差时叠加） */
  dx?: number;
  dy?: number;
  /** 是否投影，层分离时给一点景深 */
  shadow?: boolean;
  /** 轻微高亮边框，用于「这张图是重点」 */
  glow?: boolean;
  /** 混合模式 */
  blend?: React.CSSProperties['mixBlendMode'];
};

export const BoardShot: React.FC<Props> = ({
  asset,
  cx,
  cy,
  width,
  opacity = 1,
  rotateY = 0,
  rotateX = 0,
  rotate = 0,
  dx = 0,
  dy = 0,
  shadow = false,
  glow = false,
  blend,
}) => {
  const a = ASSETS[asset];
  if (!a) return null;
  const height = (width * a.h) / a.w;

  const transform = [
    `translate(-50%, -50%)`,
    `translate(${dx}px, ${dy}px)`,
    rotateY || rotateX ? `perspective(2200px) rotateY(${rotateY}deg) rotateX(${rotateX}deg)` : '',
    rotate ? `rotate(${rotate}deg)` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      style={{
        position: 'absolute',
        left: cx,
        top: cy,
        width,
        height,
        opacity,
        transform,
        transformOrigin: 'center center',
        mixBlendMode: blend,
        filter: shadow
          ? 'drop-shadow(0 26px 60px rgba(0,0,0,0.66))'
          : glow
            ? 'drop-shadow(0 0 26px rgba(226,84,58,0.28))'
            : undefined,
        willChange: 'transform, opacity',
      }}
    >
      <Img
        src={assetSrc(asset)}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </div>
  );
};

/** 一层薄薄的描边，让板子从暖黑底里「立」起来 */
export const BoardEdge: React.FC<{ cx: number; cy: number; width: number; height: number; opacity?: number }> = ({
  cx,
  cy,
  width,
  height,
  opacity = 1,
}) => (
  <div
    style={{
      position: 'absolute',
      left: cx,
      top: cy,
      width,
      height,
      transform: 'translate(-50%, -50%)',
      border: `1px solid ${COLORS.line}`,
      opacity,
      pointerEvents: 'none',
    }}
  />
);
