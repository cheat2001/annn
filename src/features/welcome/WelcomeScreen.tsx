import { Button } from '@/components/ui/Button';
import { ThemePicker } from '@/features/settings/ThemePicker';
import { t } from '@/i18n';
import { usePreferences } from '@/stores/preferences';

export function WelcomeScreen() {
  const update = usePreferences((state) => state.update);

  return (
    <main
      data-tauri-drag-region
      className="grid h-screen overflow-y-auto md:grid-cols-[1.1fr_1fr]"
    >
      <div
        data-tauri-drag-region
        className="flex flex-col items-center justify-center bg-alcove px-8 py-16 text-center text-on-alcove"
      >
        <p
          lang="km"
          className="font-khmer text-[clamp(6rem,17vw,13rem)] leading-[1.35] text-alcove-lamp"
        >
          អាន
        </p>
        <p className="mt-2">{t('welcome.meaning')}</p>
      </div>

      <div className="flex flex-col justify-center px-10 py-14 lg:px-16">
        <h1 className="text-xl font-semibold tracking-[0.18em]">ANNN</h1>
        <p className="mt-3 max-w-xs font-book text-3xl leading-snug">
          {t('brand.tagline')}
        </p>
        <p className="mt-5 max-w-sm leading-relaxed text-ink-soft">
          {t('welcome.promise')}
        </p>
        <div className="mt-10">
          <ThemePicker legend={t('welcome.theme')} />
        </div>
        <Button
          className="mt-8 self-start"
          onClick={() => void update({ welcomed: true })}
        >
          {t('welcome.start')}
        </Button>
      </div>
    </main>
  );
}
