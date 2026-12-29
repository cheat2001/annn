import { Mark } from '@/components/brand/Mark';
import { t } from '@/i18n';

export function LibraryView() {
  return (
    <div className="grid min-h-full place-items-center px-8 py-12">
      <h1 className="sr-only">{t('library.title')}</h1>
      <div className="flex max-w-sm flex-col items-center text-center">
        <Mark className="size-36 text-line" />
        {/* The shelf the arch stands on. */}
        <div className="h-px w-64 bg-line" />
        <h2 className="mt-9 font-book text-2xl">{t('library.empty.title')}</h2>
        <p className="mt-3 leading-relaxed text-ink-soft">{t('library.empty.body')}</p>
      </div>
    </div>
  );
}
