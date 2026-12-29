import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';
import { placeOf } from '@/features/assistant/place';
import { platform, type Provider, type ProviderKind } from '@/services/platform';
import { notify } from '@/stores/notices';
import { useProviders } from '@/stores/providers';
import { useSettings } from '@/stores/settings';
import { ProviderDialog, type ServiceKind } from './ProviderDialog';
import { ToolDialog } from './ToolDialog';

const KINDS: ServiceKind[] = ['anthropic', 'openai', 'ollama', 'compatible'];

/** Everything about AI. Until a provider is added here, ANNN never mentions it again. */
export function AssistantSection() {
  const { providers, loadProviders } = useProviders();
  const { language, keep, provider: preferred } = useSettings((state) => state.assistant);
  const change = useSettings((state) => state.change);
  const [editing, setEditing] = useState<{
    kind: ProviderKind;
    provider: Provider | null;
  } | null>(null);

  useEffect(() => {
    loadProviders().catch(notify.error);
  }, [loadProviders]);

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
      await loadProviders();
    } catch (error) {
      notify.error(error);
    }
  };

  const close = () => setEditing(null);
  const remove = (id: number) =>
    void attempt(async () => {
      await platform.removeProvider(id);
      if (preferred === id) change('assistant', { provider: null });
      close();
    });

  return (
    <section className="mt-10 border-t border-line pt-8">
      <h2 className="font-medium">{t('assistant.title')}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        {t('assistant.settings.help')}
      </p>

      {providers.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-y border-line">
          {providers.map((provider) => (
            <li key={provider.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate">
                  {provider.name}
                  <span className="ml-2 text-sm text-ink-soft">
                    {provider.settings.model ||
                      t(provider.kind === 'tool' ? 'tool.model' : 'provider.noModel')}
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-ink-soft">
                  {provider.local
                    ? t('provider.local')
                    : t(provider.allowed ? 'provider.allowed' : 'provider.asks', {
                        destination: placeOf(provider),
                      })}
                </p>
              </div>
              {provider.allowed && !provider.local && (
                <Button
                  variant="quiet"
                  onClick={() =>
                    void attempt(() => platform.allowProvider(provider.id, false))
                  }
                >
                  {t('provider.revoke')}
                </Button>
              )}
              <Button
                variant="quiet"
                aria-label={t('provider.edit.name', { name: provider.name })}
                onClick={() => setEditing({ kind: provider.kind, provider })}
              >
                {t('provider.edit.short')}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 flex flex-wrap gap-3">
        {KINDS.map((kind) => (
          <Button
            key={kind}
            variant="quiet"
            onClick={() => setEditing({ kind, provider: null })}
          >
            {t(`provider.add.${kind}`)}
          </Button>
        ))}
        <Button
          variant="quiet"
          onClick={() => setEditing({ kind: 'tool', provider: null })}
        >
          {t('tool.add')}
        </Button>
      </div>

      {providers.length > 0 && (
        <div className="mt-6 max-w-sm space-y-5">
          <Field label={t('assistant.language')}>
            <TextInput
              value={language}
              onChange={(event) => change('assistant', { language: event.target.value })}
            />
          </Field>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-leaf"
              checked={keep}
              onChange={(event) => change('assistant', { keep: event.target.checked })}
            />
            <span>
              {t('assistant.keep')}
              <span className="mt-1 block text-sm text-ink-soft">
                {t('assistant.keep.help')}
              </span>
            </span>
          </label>
          <Button
            variant="quiet"
            onClick={() =>
              void attempt(async () => {
                await platform.clearConversations();
                notify.say(t('assistant.cleared'));
              })
            }
          >
            {t('assistant.clear')}
          </Button>
        </div>
      )}

      {editing?.kind === 'tool' ? (
        <ToolDialog provider={editing.provider} onClose={close} onRemove={remove} />
      ) : (
        editing && (
          <ProviderDialog
            kind={editing.kind}
            provider={editing.provider}
            onClose={close}
            onRemove={remove}
          />
        )
      )}
    </section>
  );
}
