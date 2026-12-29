import { useEffect, useState } from 'react';
import { t } from '@/i18n';
import { platform, type AppInfo } from '@/services/platform';
import { ThemePicker } from './ThemePicker';

export function SettingsView() {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    // Version and folder are informational; without them the page still works.
    platform.getAppInfo().then(setInfo, () => setInfo(null));
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-8 py-12">
      <h1 className="font-book text-3xl">{t('settings.title')}</h1>

      <section className="mt-10">
        <ThemePicker legend={t('settings.theme')} />
        <p className="mt-3 text-sm text-ink-soft">{t('settings.theme.help')}</p>
      </section>

      {info && (
        <>
          <section className="mt-10 border-t border-line pt-8">
            <h2 className="font-medium">{t('settings.data')}</h2>
            <p className="mt-2 text-sm text-ink-soft">{t('settings.data.help')}</p>
            <p className="mt-3 text-sm break-all select-text">{info.dataDir}</p>
          </section>

          <section className="mt-10 border-t border-line pt-8">
            <h2 className="font-medium">{t('settings.about')}</h2>
            <p className="mt-2 text-sm text-ink-soft select-text">
              {t('settings.about.version', { version: info.version })}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
