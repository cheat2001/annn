/** Two fingers spreading or closing on a trackpad. */
export interface Pinch {
  /** How far the fingers have spread since the pinch began. 1 is where they started. */
  scale: number;
  /** Where the pinch began, in the document that was pinched. */
  x: number;
  y: number;
  done: boolean;
}

/** WebKit's own event, which TypeScript does not know. */
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

/** Without an end of their own, wheel events are over once they have been quiet this long. */
const WHEEL_REST = 180;

/**
 * WebKit reports a pinch as gesture events. Everything else reports it as a wheel with
 * Control held, which also makes Control and a mouse wheel work.
 */
export function watchPinch(
  target: Document | HTMLElement,
  onPinch: (pinch: Pinch) => void,
  signal?: AbortSignal,
) {
  const options = { signal, passive: false };
  let start: { x: number; y: number } | null = null;

  const gesture = (event: Event) => {
    // Otherwise WebKit may zoom the whole window.
    event.preventDefault();
    const { type, scale, clientX, clientY } = event as GestureEvent;
    if (type === 'gesturestart') start = { x: clientX, y: clientY };
    if (!start) return;
    const done = type === 'gestureend';
    onPinch({ ...start, scale, done });
    if (done) start = null;
  };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    target.addEventListener(type, gesture, options);

  let turned = 0;
  let rest: ReturnType<typeof setTimeout> | undefined;
  target.addEventListener(
    'wheel',
    (event) => {
      const { ctrlKey, deltaY, deltaMode, clientX: x, clientY: y } = event as WheelEvent;
      if (!ctrlKey) return;
      event.preventDefault();
      // A gesture is already telling the same story.
      if (start) return;
      // One click of a mouse wheel is far larger than a step of a trackpad.
      turned += Math.max(-24, Math.min(24, deltaMode === 0 ? deltaY : deltaY * 16));
      const pinch = { scale: Math.exp(-turned / 100), x, y };
      onPinch({ ...pinch, done: false });
      clearTimeout(rest);
      rest = setTimeout(() => {
        turned = 0;
        if (!signal?.aborted) onPinch({ ...pinch, done: true });
      }, WHEEL_REST);
    },
    options,
  );
}
