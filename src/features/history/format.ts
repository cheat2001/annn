import { t } from '@/i18n';

export function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (seconds > 0 && minutes === 0) return t('time.moment');
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t('time.minutes', { minutes });
  return rest === 0
    ? t('time.hours', { hours })
    : t('time.both', { hours, minutes: rest });
}

export function dayName(day: string, short = false): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, date).toLocaleDateString('en', {
    day: 'numeric',
    month: short ? 'short' : 'long',
    ...(short ? {} : { weekday: 'long' }),
    ...(year === new Date().getFullYear() || short ? {} : { year: 'numeric' }),
  });
}
