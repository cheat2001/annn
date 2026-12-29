import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Field';
import { Slider } from '@/components/ui/Slider';
import { DeskChoice } from '@/features/desk/DeskChoice';
import { Panel } from '@/features/reader/Panel';
import { t, type MessageKey } from '@/i18n';
import type { PageColors } from '@/services/document/types';
import { useSettings, type LightPosition, type LightScene } from '@/stores/settings';
import { AmbientLight } from './AmbientLight';
import { BUILT_IN, layers, POSITIONS } from './lighting';

const AMOUNTS = [
  'brightness',
  'warmth',
  'opacity',
  'spread',
  'softness',
  'darkness',
] as const;

/** A small page showing what a scene looks like. */
function Preview({ scene, colors }: { scene: LightScene; colors: PageColors }) {
  return (
    <span
      aria-hidden="true"
      className="relative isolate grid h-14 place-items-center overflow-hidden rounded-control border border-line font-book text-lg"
      style={{ background: colors.background, color: colors.ink }}
    >
      Aa
      <AmbientLight scene={scene} colors={colors} />
    </span>
  );
}

export function LightPanel({ colors, onClose }: { colors: PageColors; onClose(): void }) {
  const light = useSettings((state) => state.light);
  const change = useSettings((state) => state.change);
  const [name, setName] = useState('');
  const { scene, saved, preset, on } = light;

  // Adjusting anything turns the light on: the reader is looking for its effect.
  const adjust = (patch: Partial<LightScene>) =>
    change('light', { on: true, preset: null, scene: { ...scene, ...patch } });

  const presets = [
    ...Object.entries(BUILT_IN).map(([id, scene]) => ({
      id,
      name: t(`light.preset.${id}` as MessageKey),
      scene: scene as LightScene,
      own: false,
    })),
    ...saved.map((preset) => ({ ...preset, own: true })),
  ];

  const toggle = (position: LightPosition) =>
    adjust({
      positions: scene.positions.includes(position)
        ? scene.positions.filter((other) => other !== position)
        : [...scene.positions, position],
    });

  return (
    <Panel title={t('light.title')} onClose={onClose}>
      <div className="space-y-6">
        <label className="flex items-center justify-between">
          {t('light.on')}
          <input
            type="checkbox"
            role="switch"
            className="size-5 accent-leaf"
            checked={on}
            onChange={(event) => change('light', { on: event.target.checked })}
          />
        </label>

        <DeskChoice />

        <fieldset>
          <legend className="mb-2 text-sm">{t('light.presets')}</legend>
          <div className="grid grid-cols-3 gap-3">
            {presets.map((item) => (
              <div key={item.id} className="group relative">
                <label className="block text-center text-xs text-ink-soft">
                  <input
                    type="radio"
                    name="light-preset"
                    className="peer sr-only"
                    checked={on && preset === item.id}
                    onChange={() =>
                      change('light', { on: true, preset: item.id, scene: item.scene })
                    }
                  />
                  <span className="mb-1.5 block rounded-control outline-offset-2 peer-checked:outline-2 peer-checked:outline-lamp peer-focus-visible:outline-4 peer-focus-visible:outline-leaf">
                    <Preview scene={item.scene} colors={colors} />
                  </span>
                  <span className="line-clamp-2">{item.name}</span>
                </label>
                {item.own && (
                  <IconButton
                    label={t('light.remove', { name: item.name })}
                    className="absolute! top-0 right-0 size-7! bg-surface/80 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() =>
                      change('light', {
                        saved: saved.filter(({ id }) => id !== item.id),
                        preset: preset === item.id ? null : preset,
                      })
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </IconButton>
                )}
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm">{t('light.position')}</legend>
          <div className="mx-auto grid w-40 gap-1.5 rounded-panel border border-line bg-paper p-2">
            {POSITIONS.map((row) => (
              <div key={row[0]} className="flex justify-between">
                {row.map((position) => {
                  const lit = scene.positions.includes(position);
                  return (
                    <button
                      key={position}
                      type="button"
                      aria-pressed={lit}
                      aria-label={t(`light.position.${position}`)}
                      title={t(`light.position.${position}`)}
                      onClick={() => toggle(position)}
                      className="grid size-9 place-items-center rounded-full hover:bg-line/50"
                    >
                      <span
                        className={`size-4 rounded-full border ${
                          lit ? 'border-lamp bg-lamp' : 'border-ink-soft'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </fieldset>

        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-leaf"
            checked={scene.window ?? false}
            onChange={(event) => adjust({ window: event.target.checked })}
          />
          {t('light.window')}
        </label>

        <div className="space-y-4">
          {AMOUNTS.map((amount) => (
            <Slider
              key={amount}
              label={t(`light.${amount}`)}
              value={scene[amount]}
              display={`${Math.round(scene[amount] * 100)}%`}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => adjust({ [amount]: value })}
            />
          ))}
          {on && layers(scene, colors).limited && (
            <p role="status" className="text-sm text-ink-soft">
              {t('light.limited')}
            </p>
          )}
        </div>

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const id = crypto.randomUUID();
            change('light', {
              on: true,
              preset: id,
              saved: [...saved, { id, name: name.trim(), scene }],
            });
            setName('');
          }}
        >
          <TextInput
            aria-label={t('light.save.name')}
            placeholder={t('light.save.name')}
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            type="submit"
            variant="quiet"
            className="shrink-0"
            disabled={name.trim() === ''}
          >
            {t('light.save')}
          </Button>
        </form>
        <p className="text-xs leading-relaxed text-ink-soft">{t('light.note')}</p>
      </div>
    </Panel>
  );
}
