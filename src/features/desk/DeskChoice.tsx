import { t } from '@/i18n';
import { useSettings } from '@/stores/settings';
import { SURFACES, surfaceImage } from './desk';
import { toggleDesk } from './toggle';

export function DeskChoice() {
  const desk = useSettings((state) => state.desk);
  const change = useSettings((state) => state.change);
  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between">
        {t('desk.on')}
        <input
          type="checkbox"
          role="switch"
          className="size-5 accent-leaf"
          checked={desk.on}
          onChange={toggleDesk}
        />
      </label>
      {desk.on && (
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-leaf"
            checked={desk.things}
            onChange={(event) => change('desk', { things: event.target.checked })}
          />
          {t('desk.things')}
        </label>
      )}
      {desk.on && desk.things && (
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-leaf"
            checked={desk.alive}
            onChange={(event) => change('desk', { alive: event.target.checked })}
          />
          {t('desk.alive')}
        </label>
      )}
      {desk.on && (
        <fieldset>
          <legend className="sr-only">{t('desk.surface')}</legend>
          <div className="grid grid-cols-3 gap-3">
            {SURFACES.map((surface) => (
              <label key={surface} className="text-center text-xs text-ink-soft">
                <input
                  type="radio"
                  name="desk-surface"
                  className="peer sr-only"
                  checked={desk.surface === surface}
                  onChange={() => change('desk', { surface })}
                />
                <span
                  className="mb-1.5 block h-12 rounded-control border border-line bg-cover outline-offset-2 peer-checked:outline-2 peer-checked:outline-leaf peer-focus-visible:outline-4"
                  style={{ backgroundImage: `url(${surfaceImage(surface)})` }}
                />
                {t(`desk.${surface}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="text-xs leading-relaxed text-ink-soft">{t('desk.help')}</p>
    </div>
  );
}
