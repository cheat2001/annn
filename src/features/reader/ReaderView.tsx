import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mark } from '@/components/brand/Mark';
import { Button, IconButton } from '@/components/ui/Button';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { FocusPanel } from '@/features/focus/FocusPanel';
import { ReadingGuide } from '@/features/focus/ReadingGuide';
import { Soundscape } from '@/features/focus/sounds';
import { TimerBadge } from '@/features/focus/TimerBadge';
import { AmbientLight } from '@/features/light/AmbientLight';
import { LightPanel } from '@/features/light/LightPanel';
import { useDarkTheme } from '@/hooks/useDarkTheme';
import { t } from '@/i18n';
import type { Engine, Place } from '@/services/document/types';
import { platform } from '@/services/platform';
import { useNavigation } from '@/stores/navigation';
import { notify } from '@/stores/notices';
import { useSettings } from '@/stores/settings';
import { ContentsPanel } from './ContentsPanel';
import { pageColors } from './page-colors';
import { PasswordDialog } from './PasswordDialog';
import { SearchPanel } from './SearchPanel';
import { actionFor, type Action } from './shortcuts';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StylePanel } from './StylePanel';
import { TOOLS } from './tools';
import { useBook } from './useBook';
import { useReadingTime } from './useReadingTime';

/** Explaining how to bring the controls back once per launch is enough. */
let hinted = false;

type PanelName = 'contents' | 'search' | 'style' | 'lightPanel' | 'focus';

function placeText({ progress, page, minutesLeft }: Place): string {
  const parts = [
    page
      ? t('reader.pageOf', page)
      : t('reader.percent', { percent: Math.round(progress * 100) }),
  ];
  if (minutesLeft !== undefined) {
    const count = Math.round(minutesLeft);
    parts.push(count < 1 ? t('reader.minuteLeft') : t('reader.minutesLeft', { count }));
  }
  return parts.join('  ·  ');
}

export function ReaderView({ bookId }: { bookId: number }) {
  const host = useRef<HTMLDivElement>(null);
  const closeBook = useNavigation((state) => state.closeBook);
  const style = useSettings((state) => state.reader);
  const pdf = useSettings((state) => state.pdf);
  const light = useSettings((state) => state.light);
  const focus = useSettings((state) => state.focus);
  const hiddenTools = useSettings((state) => state.toolbar.hidden);
  const change = useSettings((state) => state.change);
  const darkTheme = useDarkTheme();
  const colors = useMemo(() => pageColors(style, darkTheme), [style, darkTheme]);

  const moveGuide = useRef<(next: (y: number) => number) => void>(() => {});
  const setMoveGuide = useCallback((move: typeof moveGuide.current) => {
    moveGuide.current = move;
  }, []);

  const [panel, setPanel] = useState<PanelName | null>(null);
  const [controls, setControls] = useState(true);
  const [help, setHelp] = useState(false);
  const [password, setPassword] = useState<{
    wrong: boolean;
    answer(password: string | null): void;
  } | null>(null);

  const run = (action: Action) => {
    switch (action) {
      case 'next':
        return engine?.next();
      case 'previous':
        return engine?.previous();
      case 'back':
        return engine?.back();
      case 'contents':
      case 'search':
      case 'style':
      case 'lightPanel':
      case 'focus':
        setControls(true);
        return setPanel((open) => (open === action ? null : action));
      case 'light':
        return change('light', { on: !light.on });
      case 'ruler':
        return change('focus', { aid: focus.aid === 'ruler' ? 'none' : 'ruler' });
      case 'guideUp':
        return moveGuide.current((y) => y - lineHeight);
      case 'guideDown':
        return moveGuide.current((y) => y + lineHeight);
      case 'larger':
        return resize(1);
      case 'smaller':
        return resize(-1);
      case 'hide':
        setPanel(null);
        if (controls && !hinted) {
          hinted = true;
          notify.say(t('reader.hide.hint'));
        }
        return setControls(!controls);
      case 'fullscreen':
        return void platform.toggleFullscreen().catch(notify.error);
      case 'help':
        return setHelp(true);
      case 'close':
        if (panel) setPanel(null);
        else if (!controls) setControls(true);
        else closeBook();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    // Dialogs handle their own keys.
    if (help || password || event.defaultPrevented) return;
    const action = actionFor(event);
    if (!action) return;
    // Without a guide to move, the arrows scroll as usual.
    if (action.startsWith('guide') && focus.aid === 'none') return;
    event.preventDefault();
    touch();
    run(action);
  };

  const { book, engine, place, changed, error } = useBook(
    bookId,
    host,
    {
      onKey,
      onSelection: () => {},
      onMark: () => {},
      onActivity: (y) => {
        touch();
        if (y === undefined || !host.current) return;
        const { top } = host.current.getBoundingClientRect();
        moveGuide.current(() => y - top);
      },
      onTap: () => {
        if (panel) setPanel(null);
        else setControls((shown) => !shown);
      },
      onExternalLink: (url) => void platform.openLink(url).catch(notify.error),
    },
    (engine: Engine) => engine.applyStyle(style, colors, pdf),
    (wrong) =>
      new Promise((resolve) => {
        setPassword({
          wrong,
          answer: (value) => {
            setPassword(null);
            resolve(value);
            if (value === null) closeBook();
          },
        });
      }),
  );
  const touch = useReadingTime(bookId, engine !== null);
  // PDFs have no line height of their own to ask for; this suits most of them.
  const lineHeight = book?.format === 'pdf' ? 26 : style.fontSize * style.lineHeight;

  const sounds = useRef<Soundscape | null>(null);
  useEffect(() => {
    if (!engine) return;
    if (focus.sound === 'none' && !sounds.current) return;
    (sounds.current ??= new Soundscape()).play(focus.sound, focus.volume);
  }, [engine, focus.sound, focus.volume]);
  useEffect(
    () => () => {
      sounds.current?.close();
      sounds.current = null;
    },
    [],
  );

  const resize = (direction: 1 | -1) => {
    if (book?.format === 'pdf') {
      const current = typeof pdf.zoom === 'number' ? pdf.zoom : 1;
      const zoom = Math.min(
        4,
        Math.max(0.25, current * (direction > 0 ? 1.15 : 1 / 1.15)),
      );
      change('pdf', { zoom });
    } else {
      change('reader', {
        fontSize: Math.min(40, Math.max(12, style.fontSize + direction)),
      });
    }
  };

  useEffect(() => engine?.applyStyle(style, colors, pdf), [engine, style, colors, pdf]);

  useEffect(() => {
    if (changed) notify.say(t('reader.changed'));
  }, [changed]);

  const latestKey = useRef(onKey);
  latestKey.current = onKey;
  useEffect(() => {
    const listener = (event: KeyboardEvent) => latestKey.current(event);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  const bar = `flex shrink-0 items-center gap-1 transition-opacity duration-200 ease-calm ${
    controls ? '' : 'pointer-events-none opacity-0'
  }`;

  return (
    <div
      data-theme={colors.dark ? 'dark' : 'light'}
      className="relative isolate flex h-screen flex-col bg-paper text-ink"
      style={
        {
          '--paper': colors.background,
          '--ink': colors.ink,
          '--ink-soft': `color-mix(in srgb, ${colors.ink} 78%, ${colors.background})`,
        } as React.CSSProperties
      }
    >
      <header
        data-tauri-drag-region
        inert={!controls}
        className={`${bar} h-12 pr-3 ${platform.overlaysWindowControls ? 'pl-22' : 'pl-3'}`}
      >
        <IconButton label={t('reader.back')} onClick={closeBook}>
          <ArrowLeft size={18} aria-hidden="true" />
        </IconButton>
        <h1
          data-tauri-drag-region
          className="min-w-0 flex-1 truncate px-2 text-sm text-ink-soft"
        >
          {book?.title}
        </h1>
        {engine && (
          <>
            <TimerBadge />
            {TOOLS.filter(({ name }) => !hiddenTools.includes(name)).map(
              ({ name, label, icon: Icon, panel: opens }) => (
                <IconButton
                  key={name}
                  label={t(label)}
                  active={opens && panel === name}
                  onClick={() => run(name)}
                >
                  <Icon size={18} aria-hidden="true" />
                </IconButton>
              ),
            )}
          </>
        )}
      </header>

      <main className="relative min-h-0 flex-1">
        <div
          ref={host}
          className={`absolute inset-0 transition-opacity duration-200 ${
            engine ? '' : 'opacity-0'
          }`}
        />
        {engine && <ReadingGuide lineHeight={lineHeight} onReady={setMoveGuide} />}
        {!engine && !error && (
          <div role="status" className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-5 text-ink-soft">
              <Mark className="size-16" />
              {t('reader.opening')}
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center px-8">
            <div role="alert" className="max-w-md">
              <h2 className="mb-3 font-book text-2xl">{t('reader.failed')}</h2>
              <ErrorDetails error={error} />
              <Button className="mt-6" onClick={closeBook}>
                {t('reader.back')}
              </Button>
            </div>
          </div>
        )}
        {engine && panel === 'contents' && (
          <ContentsPanel engine={engine} place={place} onClose={() => setPanel(null)} />
        )}
        {panel === 'lightPanel' && (
          <LightPanel colors={colors} onClose={() => setPanel(null)} />
        )}
        {panel === 'focus' && <FocusPanel onClose={() => setPanel(null)} />}
        {engine && panel === 'search' && (
          <SearchPanel engine={engine} onClose={() => setPanel(null)} />
        )}
        {engine && book && panel === 'style' && (
          <StylePanel
            format={book.format}
            darkTheme={darkTheme}
            onZoom={resize}
            onClose={() => setPanel(null)}
          />
        )}
      </main>

      <footer
        inert={!controls}
        className={`${bar} h-11 justify-between px-3 text-xs text-ink-soft`}
      >
        {engine && place && (
          <>
            <IconButton label={t('reader.previous')} onClick={engine.previous}>
              <ChevronLeft size={18} aria-hidden="true" />
            </IconButton>
            <span className="w-1/4 truncate">{place.chapter}</span>
            <input
              type="range"
              aria-label={t('reader.position')}
              aria-valuetext={placeText(place)}
              className="min-w-0 flex-1 accent-lamp"
              min={0}
              max={1}
              step={0.001}
              value={place.progress}
              onChange={(event) => void engine.goToFraction(event.target.valueAsNumber)}
            />
            <span className="w-1/4 truncate text-right tabular-nums">
              {placeText(place)}
            </span>
            <IconButton label={t('reader.next')} onClick={engine.next}>
              <ChevronRight size={18} aria-hidden="true" />
            </IconButton>
          </>
        )}
      </footer>

      {/* Over the bars too: a lamp lights the desk as well as the page. */}
      {light.on && <AmbientLight scene={light.scene} colors={colors} />}

      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
      {password && <PasswordDialog wrong={password.wrong} onAnswer={password.answer} />}
    </div>
  );
}
