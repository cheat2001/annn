import { useLayoutEffect, useState, type RefObject } from 'react';

/** The size of an element, followed only while it is needed. */
export function useRoom(element: RefObject<HTMLElement | null>, active: boolean) {
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const target = element.current;
    if (!active || !target) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = target;
      setRoom((old) =>
        old?.width === width && old.height === height ? old : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [element, active]);
  return room;
}
