import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import { t } from '@/i18n';
import { useSettings, type Settings } from '@/stores/settings';
import { useAloud } from './player';
import { chooseVoice, voicesFor } from './voices';

const RATES = [0.6, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

interface Props {
  /** Paragraphs can only be told apart in books that mark them. */
  paragraphs: boolean;
  className?: string;
}

export function AloudBar({ paragraphs, className = '' }: Props) {
  const { status, voices, language, passage } = useAloud();
  const { toggle, skip, repeat, stop } = useAloud.getState();
  const settings = useSettings((state) => state.aloud);
  const change = useSettings((state) => state.change);
  const playing = status === 'playing';
  const able = voicesFor(voices, language);

  const adjust = (patch: Partial<Settings['aloud']>) => {
    change('aloud', patch);
    repeat();
  };

  return (
    <section
      aria-label={t('aloud.title')}
      className={`flex shrink-0 flex-wrap items-center justify-center gap-x-1 gap-y-2 border-t border-line px-3 py-2 text-sm ${className}`}
    >
      <IconButton label={t('aloud.previous')} onClick={() => void skip(-1)}>
        <SkipBack size={17} aria-hidden="true" />
      </IconButton>
      <IconButton label={t(playing ? 'aloud.pause' : 'aloud.play')} onClick={toggle}>
        {playing ? (
          <Pause size={19} aria-hidden="true" />
        ) : (
          <Play size={19} aria-hidden="true" />
        )}
      </IconButton>
      <IconButton label={t('aloud.next')} onClick={() => void skip(1)}>
        <SkipForward size={17} aria-hidden="true" />
      </IconButton>
      <Select
        className="ml-2 w-24"
        aria-label={t('aloud.rate')}
        value={settings.rate}
        onChange={(event) => adjust({ rate: Number(event.target.value) })}
      >
        {RATES.map((rate) => (
          <option key={rate} value={rate}>
            {rate}×
          </option>
        ))}
      </Select>
      <Select
        className="ml-1 w-44"
        aria-label={t('aloud.voice')}
        value={chooseVoice(voices, language, settings.voices)?.voiceURI ?? ''}
        onChange={(event) =>
          adjust({ voices: { ...settings.voices, [language]: event.target.value } })
        }
      >
        {able.map(({ voiceURI, name, lang }) => (
          <option key={voiceURI} value={voiceURI}>
            {name} ({lang})
          </option>
        ))}
      </Select>
      {!passage && (
        <Select
          className="ml-1 w-48"
          aria-label={t('aloud.until')}
          value={
            !paragraphs && settings.until === 'paragraph' ? 'chapter' : settings.until
          }
          onChange={(event) =>
            adjust({ until: event.target.value as Settings['aloud']['until'] })
          }
        >
          {paragraphs && <option value="paragraph">{t('aloud.until.paragraph')}</option>}
          <option value="chapter">{t('aloud.until.chapter')}</option>
          <option value="book">{t('aloud.until.book')}</option>
        </Select>
      )}
      <IconButton label={t('aloud.stop')} onClick={stop}>
        <X size={18} aria-hidden="true" />
      </IconButton>
    </section>
  );
}
