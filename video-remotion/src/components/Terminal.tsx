/**
 * 终端框 —— 命令逐字打出 + 输出逐行落下。
 *
 * 逐字的原理：按 frame 算「已经打了几个字」，不做 setTimeout。
 * 这样任意跳帧（Remotion 随机访问帧）都能得到正确画面。
 */
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS } from '../config/theme';
import { ease, progress } from '../lib/anim';

export type TermLine = {
  text: string;
  /** cmd 带提示符并高亮；out 普通输出；warn 强调；ok 通过 */
  kind?: 'cmd' | 'out' | 'warn' | 'ok' | 'dim';
  /** 相对起始帧的延迟（秒） */
  delay?: number;
};

type Props = {
  lines: TermLine[];
  start: number;
  x: number;
  y: number;
  width: number;
  fontSize?: number;
  /** 打字速度：字/秒 */
  cps?: number;
  title?: string;
  /** 打字完成后的光标闪烁 */
  cursor?: boolean;
};

export const Terminal: React.FC<Props> = ({
  lines,
  start,
  x,
  y,
  width,
  fontSize = 26,
  cps = 48,
  title,
  cursor = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const boxIn = ease.out(progress(frame, start - 0.25 * fps, start + 0.25 * fps));
  const blinkOn = Math.floor(frame / (fps * 0.45)) % 2 === 0;

  const colorOf = (k?: TermLine['kind']) => {
    switch (k) {
      case 'cmd': return COLORS.ink;
      case 'warn': return COLORS.accent;
      case 'ok': return COLORS.ok;
      case 'dim': return COLORS.dimmer;
      default: return COLORS.dim;
    }
  };

  let lastEnd = 0;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        background: COLORS.bgRaised,
        border: `1px solid ${COLORS.line}`,
        borderRadius: 8,
        padding: '22px 28px 26px',
        opacity: boxIn,
        transform: `translateY(${(1 - boxIn) * 16}px)`,
        boxShadow: '0 24px 70px rgba(0,0,0,0.55)',
      }}
    >
      {title ? (
        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: 15,
            color: COLORS.dimmer,
            letterSpacing: '0.16em',
            marginBottom: 16,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: 4, background: COLORS.accent, display: 'inline-block' }} />
          {title}
        </div>
      ) : null}

      {lines.map((ln, i) => {
        const d = ln.delay ?? 0;
        const s = start + d * fps;
        const chars = Array.from(ln.text);
        const shown = Math.min(chars.length, Math.max(0, ((frame - s) / fps) * cps));
        const visible = chars.slice(0, Math.floor(shown)).join('');
        const done = shown >= chars.length;
        const lineIn = progress(frame, s, s + 0.15 * fps);
        const endFrame = s + (chars.length / cps) * fps;
        lastEnd = Math.max(lastEnd, endFrame);

        const isCmd = ln.kind === 'cmd' || ln.kind === undefined;
        // 关键：行始终渲染并占位，只是内容为空 —— 否则每出现一行，框就长高一次，视觉上会跳
        return (
          <div
            key={i}
            style={{
              fontFamily: FONTS.mono,
              fontSize,
              lineHeight: 1.72,
              color: colorOf(ln.kind),
              opacity: 1,
              whiteSpace: 'pre',
              display: 'flex',
              minHeight: fontSize * 1.72,
            }}
          >
            {isCmd ? (
              <span style={{ color: COLORS.accent, marginRight: 12, opacity: 0.9 * lineIn }}>$</span>
            ) : null}
            <span style={{ opacity: lineIn }}>
              {visible || '\u00A0'}
              {isCmd && !done && shown > 0 ? <span style={{ opacity: blinkOn ? 1 : 0.2 }}>▌</span> : null}
            </span>
          </div>
        );
      })}

      {/* 全部打完后再闪一会儿光标 */}
      {cursor ? (
        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize,
            lineHeight: 1.72,
            color: COLORS.accent,
            opacity: progress(frame, lastEnd, lastEnd + 6) * (blinkOn ? 0.9 : 0),
          }}
        >
          ▌
        </div>
      ) : null}
    </div>
  );
};
