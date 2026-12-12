/**
 * 时间线总装 —— 每个镜头是一个独立 Scene 组件，靠 Sequence 排时间。
 *
 * 加镜头只需要两步：写一个 scenes/Sxx.tsx，在 timeline.ts 的 PILOT_SCENES 里加一行。
 * 这里不写任何绝对帧号，也不写任何中文文案。
 */
import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { PILOT_SEQUENCES } from './config/timeline';
import { S01Open } from './scenes/S01Open';
import { S02Layers } from './scenes/S02Layers';
import { S03Zoom } from './scenes/S03Zoom';
import { S04Verdicts } from './scenes/S04Verdicts';
import { S05Code } from './scenes/S05Code';
import { S06OtherBoard } from './scenes/S06OtherBoard';
import { S07FiveLines } from './scenes/S07FiveLines';
import { S08ClosedLoop } from './scenes/S08ClosedLoop';
import { S09Refused } from './scenes/S09Refused';
import { S10Sources } from './scenes/S10Sources';
import { S11Matrix } from './scenes/S11Matrix';
import { S12Reproduce } from './scenes/S12Reproduce';

/** 所有 Scene 都接受一个可选的 scale（幕内时间缩放） */
type SceneComp = React.FC<{ scale?: number }>;

const SCENE_MAP: Record<string, SceneComp> = {
  S01: S01Open,
  S02: S02Layers,
  S03: S03Zoom,
  S04: S04Verdicts,
  S05: S05Code,
  S06: S06OtherBoard,
  S07: S07FiveLines,
  S08: S08ClosedLoop,
  S09: S09Refused,
  S10: S10Sources,
  S11: S11Matrix,
  S12: S12Reproduce,
};

export const Main: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#0B0A09' }}>
    {PILOT_SEQUENCES.map((sc) => {
      const Comp = SCENE_MAP[sc.id];
      if (!Comp) return null;
      return (
        <Sequence key={sc.id} name={`${sc.id} ${sc.name}`} from={sc.fromFrame} durationInFrames={sc.durationFrames}>
          <Comp scale={sc.scale ?? 1} />
        </Sequence>
      );
    })}
  </AbsoluteFill>
);
