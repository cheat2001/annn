import { Licenses } from './Licenses';
import { useEffect, useState } from 'react';
import { Word } from '@/components/brand/Word';
import { UpdatesSection } from '@/features/updates/UpdatesSection';
import { t } from '@/i18n';
import { platform, type AppInfo } from '@/services/platform';
import { usePreferences } from '@/stores/preferences';
import { AssistantSection } from './AssistantSection';
import { DataSection } from './DataSection';
import { ThemePicker } from './ThemePicker';

export function SettingsView() {
  const copyOnImport = usePreferences((state) => state.preferences?.copyOnImport);
  const update = usePreferences((state) => state.update);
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
            <label className="mt-6 flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-leaf"
                checked={copyOnImport ?? false}
                onChange={(event) => void update({ copyOnImport: event.target.checked })}
              />
              <span>
                {t('settings.copy')}
                <span className="mt-1 block text-sm text-ink-soft">
                  {t('settings.copy.help')}
                </span>
              </span>
            </label>
          </section>

          <AssistantSection />

          <DataSection />

          <UpdatesSection />

          <section className="mt-10 border-t border-line pt-8">
            <h2 className="font-medium">{t('settings.about')}</h2>
            <div className="mt-4 grid place-items-center overflow-hidden rounded-panel bg-alcove px-8 pt-10 pb-6 text-on-alcove">
              <Word className="w-56" />
              <p className="mt-4 text-sm">{t('welcome.meaning')}</p>
            </div>
            <p className="mt-2 text-sm text-ink-soft select-text">
              {t('settings.about.version', { version: info.version })}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft select-text">
              {t('credits.dictionary')}
            </p>
            <Licenses />
          </section>
        </>
      )}
    </div>
  );
}
