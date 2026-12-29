import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Rect } from '@/services/document/types';

const GAP = 10;
const EDGE = 12;

interface Props {
  label: string;
  /** What it belongs to, relative to the window. */
  near: Rect;
  className?: string;
  children: ReactNode;
}

/** A small panel beside a passage. Stays inside the window and off the passage. */
export function Popover({ label, near, className = '', children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const element = ref.current!;
    const position = () => {
      const { offsetWidth: width, offsetHeight: height } = element;
      const above = near.top - GAP - height;
      const below = near.bottom + GAP;
      const top = above >= EDGE ? above : below;
      setPlace({
        left: Math.min(
          Math.max((near.left + near.right - width) / 2, EDGE),
          innerWidth - width - EDGE,
        ),
        top: Math.min(top, Math.max(EDGE, innerHeight - height - EDGE)),
      });
    };
    position();
    // Its contents can arrive or grow after it opens.
    const observer = new ResizeObserver(position);
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={`fixed z-40 rounded-panel border border-line bg-surface text-ink shadow-panel ${className}`}
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {children}
    </div>
  );
}
