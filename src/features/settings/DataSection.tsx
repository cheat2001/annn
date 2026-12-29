import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { t } from '@/i18n';
import { platform } from '@/services/platform';
import { notify } from '@/stores/notices';

const today = () => new Date().toLocaleDateString('en-CA');

/** Backup, restore, export, import, and a check of the stored data. */
export function DataSection() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  /** One at a time, with the buttons off while it runs. */
  const run = async (work: () => Promise<string | false>) => {
    setBusy(true);
    try {
      const done = await work();
      if (done) notify.say(done);
    } catch (error) {
      notify.error(error);
    }
    setBusy(false);
  };

  const backup = () =>
    run(
      async () =>
        (await platform.createBackup(t('data.backup.name', { date: today() }))) &&
        t('data.backup.done'),
    );
  const restore = () =>
    run(async () => {
      // Every screen holds data from the old library, so start afresh.
      if (await platform.restoreBackup()) location.reload();
      setAsking(false);
      return false;
    });
  const exportNotes = (format: 'markdown' | 'json') =>
    run(
      async () =>
        (await platform.exportNotes(format, t('notes.file'))) && t('notes.exported'),
    );
  const importNotes = () =>
    run(async () => {
      const result = await platform.importNotes();
      if (!result) return false;
      if (result.missingBooks.length > 0) {
        notify.say(
          t('data.import.missing', {
            titles: result.missingBooks.slice(0, 3).join(', '),
          }),
        );
      }
      return t('data.import.done', { added: result.added, skipped: result.skipped });
    });
  const check = () =>
    run(async () => {
      const problems = await platform.checkData();
      if (problems.length > 0) console.error(problems);
      return t(problems.length === 0 ? 'data.check.good' : 'data.check.bad');
    });

  return (
    <section className="mt-10 border-t border-line pt-8">
      <h2 className="font-medium">{t('data.title')}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        {t('data.backup.help')}
      </p>
      <fieldset disabled={busy} className="mt-5 flex flex-wrap gap-3">
        <Button onClick={() => void backup()}>{t('data.backup')}</Button>
        <Button variant="quiet" onClick={() => setAsking(true)}>
          {t('data.restore')}
        </Button>
        <Button variant="quiet" onClick={() => void exportNotes('markdown')}>
          {t('data.export.markdown')}
        </Button>
        <Button variant="quiet" onClick={() => void exportNotes('json')}>
          {t('data.export.json')}
        </Button>
        <Button variant="quiet" onClick={() => void importNotes()}>
          {t('data.import')}
        </Button>
        <Button variant="quiet" onClick={() => void check()}>
          {t('data.check')}
        </Button>
      </fieldset>

      {asking && (
        <Dialog
          title={t('data.restore.title')}
          onClose={() => setAsking(false)}
          className="max-w-md"
        >
          <p className="leading-relaxed text-ink-soft">{t('data.restore.body')}</p>
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="quiet" onClick={() => setAsking(false)}>
              {t('action.cancel')}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void restore()}>
              {t('data.restore.choose')}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
