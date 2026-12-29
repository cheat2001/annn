import { useState } from 'react';
import { t } from '@/i18n';
import { dayName, duration } from './format';
import type { Day } from './statistics';

const HEIGHT = 140;
/** Round amounts of time, in minutes, for the top of the scale. */
const TOPS = [10, 20, 30, 60, 120, 180, 240, 360, 480, 720, 1440];

/** Reading time on each of the last days. One series, so one color and no legend. */
export function DaysChart({ days }: { days: Day[] }) {
  const [near, setNear] = useState<number | null>(null);
  const most = Math.max(...days.map(({ seconds }) => seconds)) / 60;
  const top = TOPS.find((minutes) => minutes >= most) ?? 1440;
  const shown = near === null ? null : days[near]!;
  const at = (index: number) => ((index + 0.5) / days.length) * 100;

  return (
    <figure>
      <div className="relative" onPointerLeave={() => setNear(null)}>
        <div className="relative ml-12" style={{ height: HEIGHT }}>
          {[1, 0.5, 0].map((part) => (
            <div
              key={part}
              className="absolute inset-x-0 border-t border-line"
              style={{ top: HEIGHT * (1 - part) }}
            >
              <span className="absolute right-full -translate-y-1/2 pr-2 text-xs whitespace-nowrap text-ink-soft tabular-nums">
                {part === 0 ? '0' : duration(top * part * 60)}
              </span>
            </div>
          ))}
          <div
            className="absolute inset-0 flex"
            role="list"
            aria-label={t('history.chart')}
          >
            {days.map(({ day, seconds }, index) => (
              <div
                key={day}
                role="listitem"
                aria-label={`${dayName(day)}: ${duration(seconds)}`}
                className="flex flex-1 items-end justify-center px-px"
                onPointerEnter={() => setNear(index)}
              >
                {seconds > 0 && (
                  <div
                    className={`w-full max-w-4 rounded-t bg-leaf ${
                      near !== null && near !== index ? 'opacity-55' : ''
                    }`}
                    style={{ height: Math.max(2, (seconds / 60 / top) * HEIGHT) }}
                  />
                )}
              </div>
            ))}
          </div>
          {shown && near !== null && (
            <div
              className="pointer-events-none absolute bottom-full z-10 mb-1 rounded-control border border-line bg-surface px-3 py-1.5 text-sm whitespace-nowrap shadow-panel"
              style={{
                left: `${at(near)}%`,
                transform: `translateX(-${at(near)}%)`,
              }}
            >
              <span className="font-medium">{duration(shown.seconds)}</span>
              <span className="ml-2 text-ink-soft">{dayName(shown.day)}</span>
            </div>
          )}
        </div>
        <div className="relative mt-2 ml-12 h-4 text-xs text-ink-soft">
          {[0, 10, 20, days.length - 1].map((index) => (
            <span
              key={index}
              className="absolute whitespace-nowrap"
              style={{
                left: `${at(index)}%`,
                transform: `translateX(-${index === 0 ? 0 : index === days.length - 1 ? 100 : 50}%)`,
              }}
            >
              {index === days.length - 1
                ? t('history.today')
                : dayName(days[index]!.day, true)}
            </span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-sm text-ink-soft">
        <summary>{t('history.table')}</summary>
        <table className="mt-2">
          <tbody>
            {days
              .filter(({ seconds }) => seconds > 0)
              .toReversed()
              .map(({ day, seconds }) => (
                <tr key={day}>
                  <th scope="row" className="py-0.5 pr-6 text-left font-normal">
                    {dayName(day)}
                  </th>
                  <td className="text-right tabular-nums">{duration(seconds)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
