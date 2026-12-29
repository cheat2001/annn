import { Minus, Plus } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { Choice } from '@/components/ui/Choice';
import { Field, Select } from '@/components/ui/Field';
import { Slider } from '@/components/ui/Slider';
import { t } from '@/i18n';
import { DEFAULTS, useSettings, type ReaderStyle } from '@/stores/settings';
import { PAGE_COLORS, pageColors } from './page-colors';
import { Panel } from './Panel';

const FONTS: ReaderStyle['font'][] = ['book', 'sans', 'khmer', 'system', 'original'];
const PAGES = [
  'auto',
  ...(Object.keys(PAGE_COLORS) as (keyof typeof PAGE_COLORS)[]),
] as const;

interface Props {
  format: 'epub' | 'pdf';
  darkTheme: boolean;
  onZoom(direction: 1 | -1): void;
  onClose(): void;
}

function PageSwatches({ darkTheme }: { darkTheme: boolean }) {
  const { page, customPage } = useSettings((state) => state.reader);
  const change = useSettings((state) => state.change);
  return (
    <fieldset>
      <legend className="mb-2 text-sm">{t('style.page')}</legend>
      <div className="grid grid-cols-4 gap-3">
        {PAGES.map((name) => {
          const { background, ink } = pageColors({ page: name, customPage }, darkTheme);
          return (
            <label key={name} className="text-center text-xs text-ink-soft">
              <input
                type="radio"
                name="page-color"
                className="peer sr-only"
                checked={page === name}
                onChange={() => change('reader', { page: name })}
              />
              <span
                className="mb-1.5 grid h-12 place-items-center rounded-control border border-line font-book text-lg outline-offset-2 peer-checked:outline-2 peer-checked:outline-leaf peer-focus-visible:outline-4"
                style={{ background, color: ink }}
              >
                Aa
              </span>
              {t(`style.page.${name}`)}
            </label>
          );
        })}
        <label className="text-center text-xs text-ink-soft">
          <input
            type="color"
            aria-label={t('style.page.customColor')}
            value={customPage}
            onChange={(event) =>
              change('reader', { page: 'custom', customPage: event.target.value })
            }
            onClick={() => change('reader', { page: 'custom' })}
            className={`mb-1.5 block h-12 w-full rounded-control border border-line bg-surface p-1 outline-offset-2 ${
              page === 'custom' ? 'outline-2 outline-leaf' : ''
            }`}
          />
          {t('style.page.custom')}
        </label>
      </div>
    </fieldset>
  );
}

function EpubStyle() {
  const desk = useSettings((state) => state.desk.on);
  const style = useSettings((state) => state.reader);
  const set = (patch: Partial<ReaderStyle>) =>
    useSettings.getState().change('reader', patch);
  return (
    <>
      <Field label={t('style.font')}>
        <Select
          value={style.font}
          onChange={(event) => set({ font: event.target.value as ReaderStyle['font'] })}
        >
          {FONTS.map((font) => (
            <option key={font} value={font}>
              {t(`style.font.${font}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Slider
        label={t('style.fontSize')}
        value={style.fontSize}
        display={`${style.fontSize} px`}
        min={12}
        max={40}
        step={1}
        onChange={(fontSize) => set({ fontSize })}
      />
      <Slider
        label={t('style.lineHeight')}
        value={style.lineHeight}
        display={style.lineHeight.toFixed(2)}
        min={1.1}
        max={2.4}
        step={0.05}
        onChange={(lineHeight) => set({ lineHeight })}
      />
      <Slider
        label={t('style.paragraphSpacing')}
        value={style.paragraphSpacing}
        display={style.paragraphSpacing.toFixed(1)}
        min={0}
        max={2}
        step={0.1}
        onChange={(paragraphSpacing) => set({ paragraphSpacing })}
      />
      {!desk && (
        <Slider
          label={t('style.width')}
          value={style.width}
          display={`${style.width} px`}
          min={420}
          max={1100}
          step={20}
          onChange={(width) => set({ width })}
        />
      )}
      <Slider
        label={t('style.margin')}
        value={style.margin}
        display={`${style.margin}%`}
        min={2}
        max={20}
        step={1}
        onChange={(margin) => set({ margin })}
      />
      <Choice
        legend={t('style.align')}
        value={style.align}
        options={(['start', 'justify', 'original'] as const).map((value) => ({
          value,
          label: t(`style.align.${value}`),
        }))}
        onChange={(align) => set({ align })}
      />
      {/* A book on the table has pages, and as many side by side as fit. */}
      {!desk && (
        <Choice
          legend={t('style.flow')}
          value={style.flow}
          options={(['paginated', 'scrolled'] as const).map((value) => ({
            value,
            label: t(`style.flow.${value}`),
          }))}
          onChange={(flow) => set({ flow })}
        />
      )}
      {!desk && style.flow === 'paginated' && (
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-leaf"
            checked={style.columns === 2}
            onChange={(event) => set({ columns: event.target.checked ? 2 : 1 })}
          />
          {t('style.columns')}
        </label>
      )}
    </>
  );
}

export function StylePanel({ format, darkTheme, onZoom, onClose }: Props) {
  const zoomKey = useSettings((state) => (state.desk.on ? 'deskZoom' : 'zoom'));
  const zoom = useSettings((state) => state.pdf[zoomKey]);
  const change = useSettings((state) => state.change);
  return (
    <Panel title={t('style.title')} onClose={onClose}>
      <div className="space-y-6">
        <PageSwatches darkTheme={darkTheme} />
        {format === 'epub' ? (
          <EpubStyle />
        ) : (
          <div>
            <Choice
              legend={t('style.zoom')}
              value={
                typeof zoom === 'number'
                  ? 'custom'
                  : (zoom as 'width' | 'page' | 'custom')
              }
              options={[
                { value: 'width', label: t('style.zoom.width') },
                { value: 'page', label: t('style.zoom.page') },
              ]}
              onChange={(value) =>
                value !== 'custom' && change('pdf', { [zoomKey]: value })
              }
            />
            <div className="mt-3 flex items-center justify-center gap-2 text-sm tabular-nums">
              <IconButton label={t('style.zoom.out')} onClick={() => onZoom(-1)}>
                <Minus size={16} aria-hidden="true" />
              </IconButton>
              <span className="w-14 text-center">
                {typeof zoom === 'number' ? `${Math.round(zoom * 100)}%` : ''}
              </span>
              <IconButton label={t('style.zoom.in')} onClick={() => onZoom(1)}>
                <Plus size={16} aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        )}
        <Button
          variant="quiet"
          onClick={() => {
            change('reader', DEFAULTS.reader);
            change('pdf', DEFAULTS.pdf);
          }}
        >
          {t('style.reset')}
        </Button>
      </div>
    </Panel>
  );
}
