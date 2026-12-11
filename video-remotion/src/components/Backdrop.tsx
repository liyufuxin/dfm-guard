/**
 * 背景层：暖黑 + 极淡暗角 + 固定种子颗粒。
 *
 * 参考片的底子是暖黑，不是纯黑；颗粒很细，目的是防止大面积纯色在 h264 压缩后出现色带。
 * 这里刻意不加光晕、不加粒子、不加渐变扫光 —— 那些在参考片里没有。
 */
import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { COLORS, STAGE } from '../config/theme';
import { seeded } from '../lib/random';

export const Backdrop: React.FC<{ grain?: boolean }> = ({ grain = true }) => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);

  const paint = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const w = 480;
      const h = 270;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      // 每 2 帧换一次种子：肉眼是噪点，不是闪烁
      const rnd = seeded(Math.floor(frame / 2), 20261211);
      const img = ctx.createImageData(w, h);
      for (let i = 0; i < w * h; i++) {
        const v = rnd.next();
        const a = v > 0.5 ? Math.round((v - 0.5) * 46) : 0;
        img.data[i * 4] = 255;
        img.data[i * 4 + 1] = 244;
        img.data[i * 4 + 2] = 230;
        img.data[i * 4 + 3] = a;
      }
      ctx.putImageData(img, 0, 0);
    },
    [frame]
  );

  useLayoutEffect(() => {
    paint(ref.current);
  }, [paint]);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg }}>
      {/* 中心极淡提亮，让主体从背景里「浮」出来，不做过曝光 */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(58% 52% at 50% 46%, rgba(58,48,42,0.55) 0%, rgba(11,10,9,0) 72%)`,
        }}
      />
      {/* 四角压暗 */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(120% 100% at 50% 50%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.72) 100%)`,
        }}
      />
      {grain ? (
        <AbsoluteFill style={{ mixBlendMode: 'overlay', opacity: 0.5 }}>
          <canvas
            ref={ref}
            style={{ width: STAGE.width, height: STAGE.height, imageRendering: 'pixelated' }}
          />
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
