import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '@/i18n';
import { notify } from '@/stores/notices';
import { formatTime, useTimer } from './timer';

/** Time left on the focus timer. Finishing is announced once and quietly. */
export function TimerBadge() {
  const { endsAt, minutes, stop } = useTimer();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      setNow(Date.now());
      if (Date.now() < endsAt) return;
      stop();
      notify.say(t('focus.timer.done', { count: minutes }));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endsAt, minutes, stop]);

  if (endsAt === null) return null;
  const time = formatTime(endsAt - now);
  return (
    <span
      role="timer"
      aria-label={t('focus.timer.left', { time })}
      className="flex items-center gap-1.5 px-2 text-sm text-ink-soft tabular-nums"
    >
      <Timer size={16} aria-hidden="true" />
      {time}
    </span>
  );
}
