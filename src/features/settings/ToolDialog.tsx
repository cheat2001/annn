import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { Field, inputStyle, TextInput } from '@/components/ui/Field';
import { CONTEXT_TOKENS } from '@/features/assistant/store';
import { t } from '@/i18n';
import {
  platform,
  toPlatformError,
  type FoundTool,
  type PlatformError,
  type Provider,
  type ToolName,
} from '@/services/platform';
import { useProviders } from '@/stores/providers';
import { BLANK } from './ProviderDialog';

const TOOLS = ['claude', 'codex', 'gemini', 'aider', 'custom'] as const;

interface Props {
  /** Null to add one. */
  provider: Provider | null;
  onRemove(id: number): void;
  onClose(): void;
}

/** Sets up an AI command-line tool that is already on this computer. */
export function ToolDialog({ provider, onRemove, onClose }: Props) {
  const [chosen, setChosen] = useState<{ tool: ToolName; path: string } | null>(
    provider?.settings.tool
      ? { tool: provider.settings.tool, path: provider.settings.path }
      : null,
  );
  const [found, setFound] = useState<FoundTool[] | null>(null);
  useEffect(() => {
    if (provider) return;
    let open = true;
    platform.findTools().then(
      (tools) => open && setFound(tools),
      (error) => {
        console.error(error);
        if (open) setFound([]);
      },
    );
    return () => {
      open = false;
    };
  }, [provider]);

  if (chosen)
    return (
      <ToolForm {...chosen} provider={provider} onRemove={onRemove} onClose={onClose} />
    );

  const pick = async (tool: ToolName) => {
    const path = await platform.chooseProgram();
    if (path) setChosen({ tool, path });
  };
  return (
    <Dialog title={t('tool.add')} onClose={onClose}>
      <p className="text-sm leading-relaxed text-ink-soft">{t('tool.help')}</p>
      {!found ? (
        <p role="status" className="mt-6 text-ink-soft">
          {t('tool.looking')}
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-line border-y border-line">
          {TOOLS.map((tool) => {
            const here = found.find((one) => one.tool === tool);
            const name = t(`tool.name.${tool}`);
            return (
              <li key={tool} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p>{name}</p>
                  <p className="mt-0.5 truncate text-sm text-ink-soft" title={here?.path}>
                    {here
                      ? here.version || here.path
                      : t(tool === 'custom' ? 'tool.custom.help' : 'tool.missing')}
                  </p>
                </div>
                {here ? (
                  <Button
                    variant="quiet"
                    aria-label={t('tool.use.name', { name })}
                    onClick={() => setChosen({ tool, path: '' })}
                  >
                    {t('tool.use')}
                  </Button>
                ) : (
                  <Button
                    variant="quiet"
                    aria-label={t('tool.choose.name', { name })}
                    onClick={() => void pick(tool)}
                  >
                    {t('tool.choose')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}

function ToolForm({
  tool,
  path: startPath,
  provider,
  onRemove,
  onClose,
}: Props & { tool: ToolName; path: string }) {
  const loadProviders = useProviders((state) => state.loadProviders);
  const id = useRef(provider?.id ?? null);
  const [name, setName] = useState(
    provider?.name ?? (tool === 'custom' ? '' : t(`tool.name.${tool}`)),
  );
  const [path, setPath] = useState(startPath);
  const [settings, setSettings] = useState({ ...BLANK, ...provider?.settings });
  const [args, setArgs] = useState(settings.args.join('\n'));
  const [checked, setChecked] = useState<FoundTool | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlatformError | null>(null);
  const set = (patch: Partial<typeof settings>) =>
    setSettings((old) => ({ ...old, ...patch }));
  const number = (value: string) => (value.trim() === '' ? null : Number(value));

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setChecked(null);
    try {
      await work();
    } catch (cause) {
      setError(toPlatformError(cause));
    }
    setBusy(false);
  };
  const save = async () => {
    const saved = await platform.saveProvider(
      id.current,
      {
        kind: 'tool',
        name: name.trim() || path,
        settings: {
          ...settings,
          tool,
          path,
          args: args.split('\n').filter((line) => line !== ''),
        },
      },
      null,
    );
    id.current = saved.id;
    await loadProviders();
    return saved.id;
  };
  const finish = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      await save();
      onClose();
    });
  };

  return (
    <Dialog
      title={
        provider
          ? t('provider.edit')
          : t('tool.add.name', { name: t(`tool.name.${tool}`) })
      }
      onClose={onClose}
    >
      <form onSubmit={finish} className="space-y-4">
        <p className="text-sm leading-relaxed text-ink-soft">{t(`tool.about.${tool}`)}</p>
        <Field label={t('provider.name')}>
          <TextInput
            required={tool !== 'custom'}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <div>
          <p className="mb-1.5 text-sm text-ink-soft">{t('tool.path')}</p>
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-sm break-all select-text">
              {path || t('tool.path.auto')}
            </p>
            <Button
              variant="quiet"
              onClick={() =>
                void attempt(async () => {
                  const next = await platform.chooseProgram();
                  if (next) setPath(next);
                })
              }
            >
              {t('tool.choose')}
            </Button>
          </div>
        </div>
        {tool === 'custom' && (
          <Field label={t('tool.args')}>
            <textarea
              rows={3}
              spellCheck={false}
              className={`${inputStyle} resize-none font-mono text-sm`}
              value={args}
              onChange={(event) => setArgs(event.target.value)}
            />
          </Field>
        )}
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() =>
            void attempt(async () => setChecked(await platform.checkTool(await save())))
          }
        >
          {t(busy ? 'provider.checking' : 'tool.check')}
        </Button>
        {checked && (
          <p role="status" className="text-sm leading-relaxed">
            {t('tool.found', { version: checked.version || checked.path })}
          </p>
        )}
        {error && (
          <div role="alert">
            <ErrorDetails error={error} />
          </div>
        )}

        <details className="text-sm">
          <summary className="text-ink-soft">{t('provider.more')}</summary>
          <div className="mt-3 space-y-4">
            {tool !== 'custom' && (
              <Field label={t('provider.model')}>
                <TextInput
                  placeholder={t('tool.model')}
                  value={settings.model}
                  onChange={(event) => set({ model: event.target.value })}
                />
              </Field>
            )}
            <Field label={t('tool.minutes')}>
              <TextInput
                type="number"
                min={1}
                max={60}
                step={1}
                placeholder="5"
                value={settings.minutes ?? ''}
                onChange={(event) => set({ minutes: number(event.target.value) })}
              />
            </Field>
            <Field label={t('provider.context')}>
              <TextInput
                type="number"
                min={4000}
                max={2_000_000}
                step={1}
                placeholder={CONTEXT_TOKENS.tool.toLocaleString('en')}
                value={settings.contextTokens ?? ''}
                onChange={(event) => set({ contextTokens: number(event.target.value) })}
              />
            </Field>
            <p className="leading-relaxed text-ink-soft">{t('provider.context.help')}</p>
          </div>
        </details>

        <div className="flex justify-between gap-3 pt-2">
          {provider ? (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => onRemove(provider.id)}
            >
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
