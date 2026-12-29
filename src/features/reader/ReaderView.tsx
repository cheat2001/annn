import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Mark } from '@/components/brand/Mark';
import { Button, IconButton } from '@/components/ui/Button';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { AloudBar } from '@/features/aloud/AloudBar';
import { useAloud } from '@/features/aloud/player';
import { AssistantActions } from '@/features/assistant/AssistantActions';
import { AssistantPanel } from '@/features/assistant/AssistantPanel';
import { useAssistant } from '@/features/assistant/store';
import { bookSize } from '@/features/desk/desk';
import { BookOnDesk } from '@/features/desk/BookOnDesk';
import { DeskTop } from '@/features/desk/DeskTop';
import { toggleDesk } from '@/features/desk/toggle';
import { useRoom } from '@/features/desk/useRoom';
import { Definition } from '@/features/dictionary/Definition';
import { isWord } from '@/features/dictionary/words';
import { roomFor, useDeep } from '@/features/focus/deep';
import { FocusPanel } from '@/features/focus/FocusPanel';
import { ReadingGuide } from '@/features/focus/ReadingGuide';
import { Soundscape } from '@/features/focus/sounds';
import { TimerBadge } from '@/features/focus/TimerBadge';
import { AmbientLight } from '@/features/light/AmbientLight';
import { LightPanel } from '@/features/light/LightPanel';
import { MarkEditor } from '@/features/notes/MarkEditor';
import { NotesPanel } from '@/features/notes/NotesPanel';
import { SelectionMenu } from '@/features/notes/SelectionMenu';
import { useAnnotations } from '@/features/notes/useAnnotations';
import { useDarkTheme } from '@/hooks/useDarkTheme';
import { t } from '@/i18n';
import type { Pinch } from '@/services/document/pinch';
import type { Engine, Place, Rect, TextSelection } from '@/services/document/types';
import { platform, type HighlightColor } from '@/services/platform';
import { useNavigation } from '@/stores/navigation';
import { notify } from '@/stores/notices';
import { useProviders } from '@/stores/providers';
import { useSettings, type LightPosition, type ReaderStyle } from '@/stores/settings';
import { ContentsPanel } from './ContentsPanel';
import { pageColors } from './page-colors';
import { pageTheme } from './page-theme';
import { PasswordDialog } from './PasswordDialog';
import { SearchPanel } from './SearchPanel';
import { actionFor, type Action } from './shortcuts';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StylePanel } from './StylePanel';
import { Toolbar } from './Toolbar';
import { useBook } from './useBook';
import { useReadingTime } from './useReadingTime';

const clamp = (low: number, high: number) => (value: number) =>
  Math.min(high, Math.max(low, value));
const clampZoom = clamp(0.25, 4);
const clampFont = clamp(12, 40);

/** Explaining how to bring the controls back once per launch is enough. */
let hinted = false;

const NO_LIGHTS: LightPosition[] = [];

/** Whatever would bring something other than the book onto the screen has to wait. */
const NOT_IN_DEEP: Action[] = [
  'contents',
  'search',
  'style',
  'notes',
  'assistant',
  'light',
  'lightPanel',
  'desk',
  'focus',
  'hide',
  'help',
];

/** In percent. Half of it lies between the text and the spine, beyond the dark of the curve. */
const CLEAR_OF_SPINE = 10;

type PanelName =
  'assistant' | 'contents' | 'search' | 'style' | 'lightPanel' | 'focus' | 'notes';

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
  const settings = useSettings();
  const { candle, out, told, enter, leave, tell } = useDeep();
  const deep = candle !== null;
  const { desk, light, sound } = roomFor(settings, { candle, told });
  const zoomKey = desk.on ? 'deskZoom' : 'zoom';
  const zoom = useSettings((state) => state.pdf[zoomKey]);
  const focus = useSettings((state) => state.focus);
  const change = useSettings((state) => state.change);
  const { providers, loadProviders } = useProviders();
  const darkTheme = useDarkTheme();
  const colors = useMemo(() => pageColors(style, darkTheme), [style, darkTheme]);

  const scene = light.on ? light.scene : null;
  const theme = useMemo(() => pageTheme(colors, scene), [colors, scene]);
  // Messages appear outside the reader, and should not break its mood either.
  useEffect(() => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(theme))
      root.style.setProperty(name, value);
    return () => Object.keys(theme).forEach((name) => root.style.removeProperty(name));
  }, [theme]);

  const latestTap = useRef(() => {});
  const tapTable = useCallback(() => latestTap.current(), []);
  const table = useRef<HTMLElement>(null);
  const room = useRoom(table, desk.on);

  const moveGuide = useRef<(next: (y: number) => number) => void>(() => {});
  const setMoveGuide = useCallback((move: typeof moveGuide.current) => {
    moveGuide.current = move;
  }, []);

  /** What the engine should look like once the book is open. */
  const shown = useRef(style);
  /** The size a pinch has reached, while it is shown. */
  const [pinching, setPinching] = useState<string | null>(null);
  const pinchEnd = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [controlsOn, setControls] = useState(true);
  const controls = controlsOn && !deep;
  const [more, setMore] = useState(false);
  /** In Deep Focus, a tap shows the way out for a moment. */
  const [exit, setExit] = useState(false);
  const [help, setHelp] = useState(false);
  const [searchFor, setSearchFor] = useState('');
  const [popup, setPopup] = useState<
    { selection: TextSelection } | { markId: number; near: Rect } | null
  >(null);
  const [password, setPassword] = useState<{
    wrong: boolean;
    answer(password: string | null): void;
  } | null>(null);

  const run = (action: Action) => {
    if (deep && NOT_IN_DEEP.includes(action)) return notify.say(t('deep.hint'));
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
      case 'notes':
      case 'assistant':
      case 'lightPanel':
      case 'focus':
        setControls(true);
        return setPanel((open) => (open === action ? null : action));
      case 'bookmark':
        return void toggleBookmark();
      case 'aloud': {
        const aloud = useAloud.getState();
        if (aloud.status !== 'off') return aloud.toggle();
        if (!engine) return;
        // A selection says where to begin.
        const from = popup && 'selection' in popup ? popup.selection.anchor : undefined;
        closePopup();
        return void aloud.readFrom(engine, from?.location);
      }
      case 'light':
        return change('light', { on: !light.on });
      case 'desk':
        toggleDesk();
        // The point of the table is that nothing else is on it.
        if (!desk.on === controls) run('hide');
        return;
      case 'deep':
        if (deep) return leave();
        if (!engine) return;
        setPanel(null);
        setExit(false);
        closePopup();
        enter();
        return notify.say(t('deep.hint'));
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
        if (popup) closePopup();
        else if (more) setMore(false);
        else if (deep) leave();
        else if (panel) setPanel(null);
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
      onSelection: (selection) => {
        // Writing a note takes the focus, and with it the selection.
        setPopup((open) =>
          selection ? { selection } : open && 'markId' in open ? open : null,
        );
      },
      onMark: (markId, near) => setPopup({ markId, near }),
      onActivity: (y) => {
        touch();
        if (y === undefined || !host.current) return;
        const { top } = host.current.getBoundingClientRect();
        moveGuide.current(() => y - top);
      },
      onTap: () => tapped(),
      onExternalLink: (url) => void platform.openLink(url).catch(notify.error),
      onPinch: (pinch) => pinched(pinch),
    },
    (engine: Engine) => engine.applyStyle(shown.current, colors, zoom),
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
  const tapped = () => {
    if (popup) setPopup(null);
    else if (deep) setExit((shown) => !shown);
    else if (panel) setPanel(null);
    else setControls((shown) => !shown);
  };
  latestTap.current = tapped;
  const touch = useReadingTime(bookId, engine !== null);

  const notes = useAnnotations(bookId, engine);
  const here = {
    chapter: place?.chapter ?? '',
    progress: place?.progress ?? 0,
  };
  const bookmarks = notes.annotations.filter(
    ({ kind, state, location }) =>
      kind === 'bookmark' && state === 'ok' && engine?.shows(location),
  );

  const closePopup = () => {
    setPopup(null);
    engine?.clearSelection();
  };
  const highlight = async (selection: TextSelection, color: HighlightColor) => {
    const { anchor } = selection;
    return notes.add({ ...anchor, ...here, kind: 'highlight', color, note: '' });
  };
  const toggleBookmark = async () => {
    if (!engine) return;
    if (bookmarks.length > 0) {
      for (const { id } of bookmarks) await notes.remove(id);
      return;
    }
    const anchor = await engine.anchorHere();
    if (anchor)
      await notes.add({ ...anchor, ...here, kind: 'bookmark', color: 'amber', note: '' });
  };
  // PDFs have no line height of their own to ask for; this suits most of them.
  const lineHeight = book?.format === 'pdf' ? 26 : style.fontSize * style.lineHeight;

  const sounds = useRef<Soundscape | null>(null);
  useEffect(() => {
    if (!engine) return;
    if (sound === 'none' && !sounds.current) return;
    (sounds.current ??= new Soundscape()).play(sound, focus.volume);
  }, [engine, sound, focus.volume]);
  useEffect(
    () => () => {
      sounds.current?.close();
      sounds.current = null;
    },
    [],
  );

  const resize = (direction: 1 | -1) => {
    if (engine?.scale) {
      change('pdf', { [zoomKey]: clampZoom(engine.scale * 1.15 ** direction) });
    } else {
      change('reader', { fontSize: clampFont(style.fontSize + direction) });
    }
  };

  /**
   * While the fingers move, the page is only stretched, which is smooth even in a long
   * chapter. It is laid out once, at its new size, when they stop.
   */
  const pinched = ({ scale, x, y, done }: Pinch) => {
    const page = host.current;
    if (!page || !engine) return;
    const before = engine.scale ?? style.fontSize;
    const after = engine.scale ? clampZoom(before * scale) : clampFont(before * scale);
    const rounded = engine.scale ? Math.round(after * 100) : Math.round(after);
    setPinching(
      engine.scale
        ? t('reader.zoom', { percent: rounded })
        : t('reader.textSize', { size: rounded }),
    );
    clearTimeout(pinchEnd.current);
    if (!done) {
      // The first event finds the page unstretched, so this is measured only once.
      if (page.style.transform === '') {
        const { left, top } = page.getBoundingClientRect();
        page.style.transformOrigin = `${x - left}px ${y - top}px`;
      }
      page.style.transform = `scale(${after / before})`;
      return;
    }
    pinchEnd.current = setTimeout(() => setPinching(null), 700);
    page.style.transform = '';
    if (engine.scale) {
      if (after === zoom) return;
      engine.holdStill?.(x, y);
      change('pdf', { [zoomKey]: after });
    } else {
      change('reader', { fontSize: rounded });
    }
  };

  const onDesk = desk.on && engine !== null;
  const size = useMemo(
    () => (onDesk && room && book?.format === 'epub' ? bookSize(room) : null),
    [onDesk, room, book?.format],
  );
  const pageStyle = useMemo<ReaderStyle>(
    () =>
      size
        ? {
            ...style,
            flow: 'paginated',
            columns: size.spread ? 2 : 1,
            width: size.spread ? Math.floor(size.width / 2) : size.width,
            // Text keeps clear of the spine.
            margin: Math.max(CLEAR_OF_SPINE, style.margin + 3),
          }
        : style,
    [size, style],
  );
  shown.current = pageStyle;

  // Before the page is painted, so that a pinch ends without a flash of the old size.
  useLayoutEffect(
    () => engine?.applyStyle(pageStyle, colors, zoom),
    [engine, pageStyle, colors, zoom],
  );

  // The AI is optional, so failing to list providers must not disturb reading.
  useEffect(() => void loadProviders().catch(console.error), [loadProviders]);
  // A conversation belongs to its book, and nobody waits for its answer any more.
  useEffect(() => () => useAssistant.getState().reset(), [bookId]);

  useEffect(() => leave, [bookId, leave]);
  useEffect(() => {
    if (!exit) return;
    const timer = setTimeout(() => setExit(false), 5000);
    return () => clearTimeout(timer);
  }, [exit]);
  // The end of the candle must not break into a sentence, so it is told at the next page.
  const lastPage = useRef<string | undefined>(undefined);
  const location = place?.location;
  useEffect(() => {
    if (!out) lastPage.current = undefined;
    else if (lastPage.current === undefined) lastPage.current = location;
    else if (location !== lastPage.current && !told) {
      tell();
      notify.say(t('deep.done', { count: candle!.minutes }));
    }
  }, [out, told, tell, location, candle]);

  const aloud = useAloud((state) => state.status);
  useEffect(() => () => useAloud.getState().stop(), [bookId]);
  // Listening is reading too, though nothing is touched.
  useEffect(() => {
    if (aloud !== 'playing') return;
    const timer = setInterval(touch, 30_000);
    return () => clearInterval(timer);
  }, [aloud, touch]);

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

  const marked =
    popup && 'markId' in popup
      ? notes.annotations.find(({ id }) => id === popup.markId)
      : undefined;

  const bar = `flex shrink-0 items-center gap-1 transition-opacity duration-200 ease-calm ${
    controls ? '' : 'pointer-events-none opacity-0'
  } ${onDesk ? 'mx-2 my-1 rounded-panel bg-paper shadow-panel' : ''}`;
  const lights = light.on ? light.scene.positions : NO_LIGHTS;

  return (
    <div
      data-theme={colors.dark ? 'dark' : 'light'}
      className="relative isolate flex h-screen flex-col bg-paper text-ink"
      style={
        {
          ...theme,
          '--paper': colors.background,
        } as React.CSSProperties
      }
    >
      {onDesk && (
        <DeskTop
          surface={desk.surface}
          dark={colors.dark}
          scene={scene}
          laid={desk.things}
          alive={desk.alive}
          timed={deep}
          onTap={tapTable}
        />
      )}
      <header
        data-tauri-drag-region
        inert={!controls}
        className={`${bar} ${onDesk ? 'h-10' : 'h-12'} pr-3 ${platform.overlaysWindowControls ? 'pl-22' : 'pl-3'}`}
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
            <Toolbar
              open={panel}
              marked={bookmarks.length > 0}
              more={more}
              onMore={setMore}
              onTool={run}
            />
          </>
        )}
      </header>

      <main ref={table} className="relative min-h-0 flex-1">
        <BookOnDesk
          size={size}
          sheets={onDesk && book?.format === 'pdf'}
          scrolls={book?.format === 'pdf'}
          bars={controls}
          book={book}
          chapter={place?.chapter ?? ''}
          progress={place?.progress ?? 0}
          lights={lights}
          dark={colors.dark}
        >
          <div
            ref={host}
            className={`absolute inset-0 transition-opacity duration-200 ${
              engine ? '' : 'opacity-0'
            }`}
          />
          {engine && <ReadingGuide lineHeight={lineHeight} onReady={setMoveGuide} />}
        </BookOnDesk>
        {deep && exit && (
          <Button
            variant="quiet"
            className="absolute top-4 left-1/2 z-30 -translate-x-1/2 shadow-panel"
            onClick={leave}
          >
            {t('deep.leave')}
          </Button>
        )}
        {pinching && (
          <p
            role="status"
            className="pointer-events-none absolute top-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-surface px-4 py-1.5 text-sm tabular-nums shadow-panel"
          >
            {pinching}
          </p>
        )}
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
        {panel === 'focus' && (
          <FocusPanel onDeep={() => run('deep')} onClose={() => setPanel(null)} />
        )}
        {engine && book && panel === 'assistant' && (
          <AssistantPanel engine={engine} book={book} onClose={() => setPanel(null)} />
        )}
        {engine && panel === 'notes' && (
          <NotesPanel
            annotations={notes.annotations}
            onGo={({ location }) => void engine.goTo(location)}
            onRemove={(id) => void notes.remove(id)}
            onSearch={(text) => {
              setSearchFor(text);
              setPanel('search');
            }}
            onClose={() => setPanel(null)}
          />
        )}
        {engine && panel === 'search' && (
          <SearchPanel
            key={searchFor}
            engine={engine}
            initial={searchFor}
            onClose={() => setPanel(null)}
          />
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

      {aloud !== 'off' && aloud !== 'starting' && (
        <AloudBar
          paragraphs={book?.format === 'epub'}
          className={`${controls ? '' : 'hidden'} ${onDesk ? 'bg-paper' : ''}`}
        />
      )}

      <footer
        inert={!controls}
        className={`${bar} ${onDesk ? 'h-9' : 'h-11'} justify-between px-3 text-xs text-ink-soft`}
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
              className="h-1.5 min-w-0 flex-1 appearance-none rounded-full outline-offset-4 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-lamp [&::-webkit-slider-thumb]:bg-paper"
              // The system's own track is a cold grey on every page.
              style={{
                background: `linear-gradient(90deg, var(--lamp) ${place.progress * 100}%, color-mix(in srgb, var(--ink) 20%, transparent) 0)`,
              }}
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

      {popup && 'selection' in popup && (
        <SelectionMenu
          selection={popup.selection}
          onHighlight={(color) =>
            void highlight(popup.selection, color).then((made) => made && closePopup())
          }
          onNote={async () => {
            const made = await highlight(popup.selection, 'amber');
            if (!made) return;
            engine?.clearSelection();
            setPopup({ markId: made.id, near: popup.selection.rect });
          }}
          onSpeak={() => {
            // The selection stays, to show what is being read.
            setPopup(null);
            void useAloud.getState().readText(popup.selection.anchor.text);
          }}
          onDone={closePopup}
        >
          {providers.length > 0 && !deep && (
            <AssistantActions
              onAction={(action) => {
                useAssistant
                  .getState()
                  .setPassage(popup.selection.anchor, action ?? undefined);
                closePopup();
                setControls(true);
                setPanel('assistant');
              }}
            />
          )}
          {book && isWord(popup.selection.anchor.text) && (
            <Definition
              anchor={popup.selection.anchor}
              source={{ bookId, bookTitle: book.title, chapter: here.chapter }}
            />
          )}
        </SelectionMenu>
      )}
      {marked && popup && 'markId' in popup && (
        <MarkEditor
          key={marked.id}
          annotation={marked}
          near={popup.near}
          onChange={(patch) => void notes.update(marked.id, patch)}
          onRemove={() => {
            setPopup(null);
            void notes.remove(marked.id);
          }}
        />
      )}

      {/* Windows open above the light, so they take the colour the page has under it. */}
      <div
        className="contents"
        style={{ '--paper': theme['--surface'] } as React.CSSProperties}
      >
        {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
        {password && <PasswordDialog wrong={password.wrong} onAnswer={password.answer} />}
      </div>
    </div>
  );
}
