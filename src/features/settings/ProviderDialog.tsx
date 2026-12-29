import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { Field, Select, TextInput } from '@/components/ui/Field';
import { CONTEXT_TOKENS } from '@/features/assistant/store';
import { t } from '@/i18n';
import {
  platform,
  toPlatformError,
  type PlatformError,
  type Provider,
  type ProviderKind,
  type ProviderSettings,
} from '@/services/platform';
import { useProviders } from '@/stores/providers';

/** Services reached over the network, or a server on this computer. */
export type ServiceKind = Exclude<ProviderKind, 'tool'>;

const NEW: Record<ServiceKind, { name: string; settings: Partial<ProviderSettings> }> = {
  anthropic: { name: 'Claude', settings: { model: 'claude-opus-5-6' } },
  openai: { name: 'OpenAI', settings: {} },
  ollama: { name: 'Ollama', settings: { baseUrl: 'http://127.0.0.1:11434' } },
  compatible: { name: '', settings: {} },
};

export const BLANK: ProviderSettings = {
  baseUrl: '',
  model: '',
  effort: '',
  temperature: null,
  contextTokens: null,
  remoteHost: '',
  tool: null,
  path: '',
  args: [],
  minutes: null,
};

interface Props {
  kind: ServiceKind;
  /** Null to add one. */
  provider: Provider | null;
  onRemove(id: number): void;
  onClose(): void;
}

export function ProviderDialog({ kind, provider, onRemove, onClose }: Props) {
  const loadProviders = useProviders((state) => state.loadProviders);
  const [saved, setSaved] = useState(provider);
  /** Kept apart from the state, which one check can need before it is drawn again. */
  const id = useRef(provider?.id ?? null);
  const [name, setName] = useState(provider?.name ?? NEW[kind].name);
  const [key, setKey] = useState('');
  const [settings, setSettings] = useState<ProviderSettings>({
    ...BLANK,
    ...NEW[kind].settings,
    ...provider?.settings,
  });
  const [models, setModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlatformError | null>(null);

  const set = (patch: Partial<ProviderSettings>) =>
    setSettings((old) => ({ ...old, ...patch }));
  const number = (value: string) => (value.trim() === '' ? null : Number(value));

  /** Runs with the buttons off, and shows what went wrong beside them. */
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(toPlatformError(cause));
    }
    setBusy(false);
  };
  const save = async (values = settings) => {
    const result = await platform.saveProvider(
      id.current,
      { kind, name: name.trim() || values.baseUrl, settings: values },
      key.trim() || null,
    );
    id.current = result.id;
    setSaved(result);
    setKey('');
    await loadProviders();
    return result;
  };
  const check = () =>
    attempt(async () => {
      setModels(null);
      const { id: checked } = await save();
      const found = await platform.listModels(checked);
      setModels(found);
      if (found.length > 0 && !found.includes(settings.model)) {
        const next = { ...settings, model: found[0]! };
        setSettings(next);
        await save(next);
      }
    });
  const finish = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      await save();
      onClose();
    });
  };

  const hasAddress = kind === 'compatible' || kind === 'ollama';
  return (
    <Dialog
      title={t(provider ? 'provider.edit' : `provider.add.${kind}`)}
      onClose={onClose}
    >
      <form onSubmit={finish} className="space-y-4">
        <p className="text-sm leading-relaxed text-ink-soft">
          {t(`provider.help.${kind}`)}
        </p>
        <Field label={t('provider.name')}>
          <TextInput
            required={kind !== 'compatible'}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {hasAddress && (
          <Field label={t('provider.address')}>
            <TextInput
              required
              type="url"
              placeholder="http://127.0.0.1:1234/v1"
              value={settings.baseUrl}
              onChange={(event) => set({ baseUrl: event.target.value })}
            />
          </Field>
        )}
        {kind !== 'ollama' && (
          <Field
            label={t(kind === 'compatible' ? 'provider.key.optional' : 'provider.key')}
          >
            <TextInput
              type="password"
              autoComplete="off"
              required={kind !== 'compatible' && !saved?.hasKey}
              placeholder={saved?.hasKey ? t('provider.key.saved') : ''}
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </Field>
        )}
        <Button variant="quiet" disabled={busy} onClick={() => void check()}>
          {t(busy ? 'provider.checking' : 'provider.check')}
        </Button>
        {models && (
          <p role="status" className="text-sm">
            {models.length === 0
              ? t(`provider.noModels${kind === 'ollama' ? '.ollama' : ''}`)
              : t('provider.works', { count: models.length })}
          </p>
        )}
        {error && (
          <div role="alert">
            <ErrorDetails error={error} />
          </div>
        )}

        <Field label={t('provider.model')}>
          {models && models.length > 0 ? (
            <Select
              value={settings.model}
              onChange={(event) => set({ model: event.target.value })}
            >
              {models.map((model) => (
                <option key={model}>{model}</option>
              ))}
            </Select>
          ) : (
            <TextInput
              placeholder={t('provider.model.placeholder')}
              value={settings.model}
              onChange={(event) => set({ model: event.target.value })}
            />
          )}
        </Field>

        <details className="text-sm">
          <summary className="text-ink-soft">{t('provider.more')}</summary>
          <div className="mt-3 space-y-4">
            {kind === 'anthropic' ? (
              <Field label={t('provider.effort')}>
                <Select
                  value={settings.effort}
                  onChange={(event) => set({ effort: event.target.value })}
                >
                  {(['', 'low', 'medium', 'high'] as const).map((effort) => (
                    <option key={effort} value={effort}>
                      {t(`provider.effort.${effort || 'default'}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <Field label={t('provider.temperature')}>
                <TextInput
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  placeholder={t('provider.default')}
                  value={settings.temperature ?? ''}
                  onChange={(event) => set({ temperature: number(event.target.value) })}
                />
              </Field>
            )}
            <Field label={t('provider.context')}>
              <TextInput
                type="number"
                min={4000}
                max={2_000_000}
                step={1}
                placeholder={CONTEXT_TOKENS[kind].toLocaleString('en')}
                value={settings.contextTokens ?? ''}
                onChange={(event) => set({ contextTokens: number(event.target.value) })}
              />
            </Field>
            <p className="leading-relaxed text-ink-soft">{t('provider.context.help')}</p>
          </div>
        </details>

        <div className="flex justify-between gap-3 pt-2">
          {saved ? (
            <Button variant="danger" disabled={busy} onClick={() => onRemove(saved.id)}>
              {t('action.remove')}
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={busy}>
            {t('action.save')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
