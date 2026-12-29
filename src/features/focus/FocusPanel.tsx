import { Button } from '@/components/ui/Button';
import { Choice } from '@/components/ui/Choice';
import { Field, Select } from '@/components/ui/Field';
import { Slider } from '@/components/ui/Slider';
import { Panel } from '@/features/reader/Panel';
import { TOOLS, type Tool } from '@/features/reader/tools';
import { t } from '@/i18n';
import { useSettings, type Settings } from '@/stores/settings';
import { useTimer } from './timer';

type Focus = Settings['focus'];
const SOUNDS: Focus['sound'][] = ['none', 'rain', 'stream', 'fire', 'hush'];

interface Props {
  onDeep(): void;
  onClose(): void;
}

export function FocusPanel({ onDeep, onClose }: Props) {
  const focus = useSettings((state) => state.focus);
  const deep = useSettings((state) => state.deep);
  const shownTools = useSettings((state) => state.toolbar.shown);
  const change = useSettings((state) => state.change);
  const { endsAt, start, stop } = useTimer();
  const set = (patch: Partial<Focus>) => change('focus', patch);

  const toggleTool = (tool: Tool, shown: boolean) =>
    change('toolbar', {
      shown: shown ? [...shownTools, tool] : shownTools.filter((name) => name !== tool),
    });

  return (
    <Panel title={t('focus.title')} onClose={onClose}>
      <div className="space-y-8">
        <section className="space-y-4">
          <h3 className="text-sm">{t('deep.title')}</h3>
          <p className="text-sm text-ink-soft">{t('deep.help')}</p>
          <Slider
            label={t('deep.minutes')}
            value={deep.minutes}
            display={t('focus.timer.minutes', { count: deep.minutes })}
            min={5}
            max={120}
            step={5}
            onChange={(minutes) => change('deep', { minutes })}
          />
          <Field label={t('deep.sound')}>
            <Select
              value={deep.sound}
              onChange={(event) =>
                change('deep', { sound: event.target.value as Focus['sound'] })
              }
            >
              {SOUNDS.map((sound) => (
                <option key={sound} value={sound}>
                  {t(`focus.sound.${sound}`)}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-leaf"
              checked={deep.fullscreen}
              onChange={(event) => change('deep', { fullscreen: event.target.checked })}
            />
            {t('deep.fullscreen')}
          </label>
          <Button onClick={onDeep}>{t('deep.start')}</Button>
        </section>

        <section className="space-y-4 border-t border-line pt-6">
          <Choice
            legend={t('focus.aid')}
            value={focus.aid}
            options={(['none', 'ruler', 'spotlight'] as const).map((value) => ({
              value,
              label: t(`focus.aid.${value}`),
            }))}
            onChange={(aid) => set({ aid })}
          />
          {focus.aid !== 'none' && (
            <>
              <p className="text-sm text-ink-soft">{t('focus.aid.help')}</p>
              <Slider
                label={t('focus.lines')}
                value={focus.lines}
                display={
                  focus.lines === 1
                    ? t('focus.lines.one')
                    : t('focus.lines.count', { count: focus.lines })
                }
                min={1}
                max={10}
                step={1}
                onChange={(lines) => set({ lines })}
              />
              <Slider
                label={t('focus.dim')}
                value={focus.dim}
                display={`${Math.round(focus.dim * 100)}%`}
                min={0.1}
                max={0.95}
                step={0.05}
                onChange={(dim) => set({ dim })}
              />
            </>
          )}
        </section>

        <section className="space-y-4 border-t border-line pt-6">
          <h3 className="text-sm">{t('focus.timer')}</h3>
          <Slider
            label={t('focus.timer.length')}
            value={focus.timer}
            display={t('focus.timer.minutes', { count: focus.timer })}
            min={5}
            max={120}
            step={5}
            onChange={(timer) => set({ timer })}
          />
          <Button
            variant="quiet"
            onClick={() => (endsAt === null ? start(focus.timer) : stop())}
          >
            {t(endsAt === null ? 'focus.timer.start' : 'focus.timer.stop')}
          </Button>
        </section>

        <section className="space-y-4 border-t border-line pt-6">
          <Field label={t('focus.sound')}>
            <Select
              value={focus.sound}
              onChange={(event) => set({ sound: event.target.value as Focus['sound'] })}
            >
              {SOUNDS.map((sound) => (
                <option key={sound} value={sound}>
                  {t(`focus.sound.${sound}`)}
                </option>
              ))}
            </Select>
          </Field>
          {focus.sound !== 'none' && (
            <Slider
              label={t('focus.volume')}
              value={focus.volume}
              display={`${Math.round(focus.volume * 100)}%`}
              min={0}
              max={1}
              step={0.01}
              onChange={(volume) => set({ volume })}
            />
          )}
        </section>

        <fieldset className="border-t border-line pt-6">
          <legend className="float-left mb-3 text-sm">{t('toolbar.title')}</legend>
          <p className="clear-both mb-3 text-sm text-ink-soft">{t('toolbar.help')}</p>
          <div className="grid grid-cols-1 gap-2">
            {TOOLS.map(({ name, label }) => (
              <label key={name} className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-leaf"
                  checked={shownTools.includes(name)}
                  onChange={(event) => toggleTool(name, event.target.checked)}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Panel>
  );
}
