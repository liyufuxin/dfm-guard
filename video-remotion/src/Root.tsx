/**
 * Composition 注册 —— 只有两个：Pilot（样片 28s）与 Full（整片，待补）。
 * 改时长只改 config/timeline.ts，这里跟着走。
 */
import React from 'react';
import { Composition } from 'remotion';
import { Main } from './Main';
import { PILOT_DURATION_SEC, toFrames } from './config/timeline';
import { STAGE } from './config/theme';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="Pilot"
      component={Main}
      durationInFrames={toFrames(PILOT_DURATION_SEC)}
      fps={STAGE.fps}
      width={STAGE.width}
      height={STAGE.height}
    />
  </>
);
