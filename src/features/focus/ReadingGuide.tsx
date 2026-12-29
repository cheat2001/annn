import { useEffect, useRef } from 'react';
import { useSettings } from '@/stores/settings';

interface Props {
  /** Height of one line of text, in pixels. */
  lineHeight: number;
  /** Receives a function that moves the guide to a height within the page. */
  onReady(move: (move: (y: number) => number) => void): void;
}

/**
 * Keeps attention on a few lines. The ruler shows them between two edges; the
 * spotlight fades everything else in a soft pool. Moves without rendering React.
 */
export function ReadingGuide({ lineHeight, onReady }: Props) {
  const { aid, lines, dim } = useSettings((state) => state.focus);
  const frame = useRef<HTMLDivElement>(null);
  const y = useRef<number | null>(null);
  const height = Math.max(1, lines) * lineHeight;

  useEffect(() => {
    onReady((next) => {
      const element = frame.current;
      if (!element) return;
      const room = element.clientHeight;
      y.current = Math.min(Math.max(next(y.current ?? room * 0.35), height / 2), room);
      element.style.setProperty('--y', `${y.current}px`);
    });
  }, [height, onReady]);

  if (aid === 'none') return null;
  const veil = `color-mix(in srgb, var(--paper) ${Math.round(dim * 100)}%, transparent)`;
  const half = height / 2;
  const [top, bottom] = [`calc(var(--y) - ${half}px)`, `calc(var(--y) + ${half}px)`];
  const background =
    aid === 'ruler'
      ? `linear-gradient(${veil} 0 ${top}, transparent ${top} ${bottom}, ${veil} ${bottom})`
      : `radial-gradient(ellipse 75% ${height * 1.6}px at 50% var(--y), transparent 45%, ${veil} 100%)`;

  return (
    <div
      ref={frame}
      data-guide={aid}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5]"
      style={{ '--y': `${y.current ?? 260}px`, background } as React.CSSProperties}
    >
      {aid === 'ruler' && (
        <>
          <div className="absolute inset-x-0 h-px bg-lamp/70" style={{ top }} />
          <div className="absolute inset-x-0 h-px bg-lamp/70" style={{ top: bottom }} />
        </>
      )}
    </div>
  );
}
