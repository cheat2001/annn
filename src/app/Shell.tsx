import type { ComponentType } from 'react';
import { Mark } from '@/components/brand/Mark';
import { HistoryView } from '@/features/history/HistoryView';
import { LibraryView } from '@/features/library/LibraryView';
import { NotesView } from '@/features/notes/NotesView';
import { SettingsView } from '@/features/settings/SettingsView';
import { WordsView } from '@/features/words/WordsView';
import { t } from '@/i18n';
import { platform } from '@/services/platform';
import { useNavigation, type View } from '@/stores/navigation';

const VIEWS: Record<View, ComponentType> = {
  library: LibraryView,
  notes: NotesView,
  words: WordsView,
  history: HistoryView,
  settings: SettingsView,
};

export function Shell() {
  const { view, go } = useNavigation();
  const Current = VIEWS[view];

  return (
    <div className="flex h-screen flex-col">
      <header
        data-tauri-drag-region
        className={`flex h-14 shrink-0 items-center justify-between border-b border-line pr-5 ${
          platform.overlaysWindowControls ? 'pl-24' : 'pl-5'
        }`}
      >
        <div className="pointer-events-none flex items-center gap-2.5">
          <Mark className="size-6 text-leaf" />
          <span className="text-sm font-semibold tracking-[0.18em]">ANNN</span>
        </div>
        <nav aria-label={t('nav.label')} className="flex gap-1">
          {(Object.keys(VIEWS) as View[]).map((name) => (
            <button
              key={name}
              type="button"
              aria-current={view === name ? 'page' : undefined}
              onClick={() => go(name)}
              className="rounded-control px-3 py-1.5 text-sm text-ink-soft transition-colors duration-150 ease-calm hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-lamp aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
            >
              {t(`nav.${name}`)}
            </button>
          ))}
        </nav>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <Current />
      </main>
    </div>
  );
}
