/**
 * 角标 —— 右上角的幕次，像素级克制：小、灰、字距开。
 * 参考片用它给观众一个「现在到第几段」的锚点，不做花哨页码动画。
 */
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { COLORS, FONTS, STAGE } from '../config/theme';
import { progress } from '../lib/anim';

type Props = {
  /** 如「01 / 05」 */
  index: string;
  /** 起始帧 */
  start: number;
  /** 右上角附加信息，如工程名 */
  right?: string;
  /** 左上角也可以放一条 */
  left?: string;
};

export const Tag: React.FC<Props> = ({ index, start, right, left }) => {
  const frame = useCurrentFrame();
  const o = progress(frame, start, start + 18);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          right: STAGE.padX,
          top: STAGE.padY * 0.52,
          fontFamily: FONTS.mono,
          fontSize: 18,
          letterSpacing: '0.24em',
          color: COLORS.dimmer,
          opacity: o * 0.82,
        }}
      >
        {index}
      </div>
      {right ? (
        <div
          style={{
            position: 'absolute',
            right: STAGE.padX,
            top: STAGE.padY * 0.52 + 30,
            fontFamily: FONTS.mono,
            fontSize: 16,
            letterSpacing: '0.1em',
            color: COLORS.faint,
            opacity: o * 0.9,
          }}
        >
          {right}
        </div>
      ) : null}
      {left ? (
        <div
          style={{
            position: 'absolute',
            left: STAGE.padX,
            top: STAGE.padY * 0.52,
            fontFamily: FONTS.body,
            fontSize: 19,
            letterSpacing: '0.14em',
            color: COLORS.dimmer,
            opacity: o * 0.9,
          }}
        >
          {left}
        </div>
      ) : null}
    </>
  );
};
