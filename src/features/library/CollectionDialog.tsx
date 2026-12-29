import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';
import { platform, type Collection } from '@/services/platform';
import { useLibrary } from '@/stores/library';
import { notify } from '@/stores/notices';

interface Props {
  /** Missing when creating a new one. */
  collection?: Collection;
  onClose(result?: { selected: number | null }): void;
}

export function CollectionDialog({ collection, onClose }: Props) {
  const load = useLibrary((state) => state.load);
  const [name, setName] = useState(collection?.name ?? '');

  const save = async () => {
    try {
      let id = collection?.id;
      if (id === undefined) id = (await platform.createCollection(name)).id;
      else await platform.renameCollection(id, name);
      await load();
      onClose({ selected: id });
    } catch (error) {
      notify.error(error);
    }
  };

  const remove = async () => {
    if (!collection) return;
    try {
      await platform.removeCollection(collection.id);
      await load();
      onClose({ selected: null });
    } catch (error) {
      notify.error(error);
    }
  };

  return (
    <Dialog
      title={t(collection ? 'library.collection.rename' : 'library.collection.new')}
      onClose={() => onClose()}
      className="max-w-md"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field label={t('library.collection.name')}>
          <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="mt-6 flex justify-end">
          <Button type="submit" disabled={name.trim() === ''}>
            {t(collection ? 'action.save' : 'library.collection.create')}
          </Button>
        </div>
      </form>
      {collection && (
        <div className="mt-6 border-t border-line pt-5">
          <p className="mb-4 text-sm text-ink-soft">
            {t('library.collection.remove.confirm', { name: collection.name })}
          </p>
          <Button variant="danger" onClick={() => void remove()}>
            {t('library.collection.remove')}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
