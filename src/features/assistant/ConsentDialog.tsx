import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { t } from '@/i18n';
import type { Provider } from '@/services/platform';
import { placeOf } from './place';

interface Props {
  provider: Provider;
  onAgree(): void;
  onClose(): void;
}

/** Asked once for each place text can go, before anything is sent there. */
export function ConsentDialog({ provider, onAgree, onClose }: Props) {
  const place = { name: provider.name, destination: placeOf(provider) };
  return (
    <Dialog title={t('consent.title', place)} onClose={onClose} className="max-w-md">
      <div className="space-y-3 leading-relaxed text-ink-soft">
        <p>{t('consent.what', place)}</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>{t('consent.question')}</li>
          <li>{t('consent.book')}</li>
          <li>{t('consent.title.sent')}</li>
        </ul>
        <p>{t('consent.after', place)}</p>
        {provider.settings.tool === 'custom' && <p>{t('consent.custom')}</p>}
        <p>{t('consent.undo')}</p>
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="quiet" onClick={onClose}>
          {t('action.cancel')}
        </Button>
        <Button onClick={onAgree}>{t('consent.agree')}</Button>
      </div>
    </Dialog>
  );
}
