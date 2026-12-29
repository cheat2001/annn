import { useCallback, useEffect, useState } from 'react';
import { t } from '@/i18n';
import type { Engine } from '@/services/document/types';
import { platform, type Annotation, type NewAnnotation } from '@/services/platform';
import { notify } from '@/stores/notices';
import { HIGHLIGHTS } from './colors';

const inOrder = (a: Annotation, b: Annotation) => a.progress - b.progress || a.id - b.id;

/** The annotations of the open book: loaded, checked against its text, and drawn. */
export function useAnnotations(bookId: number, engine: Engine | null) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);

  const put = useCallback(
    (changed: Annotation) =>
      setAnnotations((all) =>
        [...all.filter(({ id }) => id !== changed.id), changed].sort(inOrder),
      ),
    [],
  );

  useEffect(() => {
    if (!engine) return;
    let closed = false;
    const load = async () => {
      const all = await platform.listAnnotations(bookId);
      if (closed) return;
      setAnnotations(all);
      // After the file changes, nothing is drawn until its words have been found again.
      let lost = 0;
      for (const annotation of all.filter(({ state }) => state === 'unchecked')) {
        const location = await engine.resolve(annotation);
        if (closed) return;
        const settled = await platform.settleAnnotation(annotation.id, location);
        if (settled.state === 'lost') lost++;
        if (closed) return;
        put(settled);
      }
      if (lost > 0)
        notify.say(
          lost === 1 ? t('notes.lostOne') : t('notes.lostCount', { count: lost }),
        );
    };
    load().catch((error) => !closed && notify.error(error));
    return () => {
      closed = true;
    };
  }, [bookId, engine, put]);

  useEffect(() => {
    engine?.showMarks(
      annotations
        .filter(({ kind, state }) => kind === 'highlight' && state === 'ok')
        .map(({ id, location, color }) => ({ id, location, color: HIGHLIGHTS[color] })),
    );
  }, [engine, annotations]);

  /** Runs a change and shows its result, or says why it failed. */
  const run = useCallback(
    async (change: Promise<Annotation>) => {
      try {
        const annotation = await change;
        put(annotation);
        return annotation;
      } catch (error) {
        notify.error(error);
        return null;
      }
    },
    [put],
  );

  return {
    annotations,
    add: (annotation: NewAnnotation) => run(platform.addAnnotation(bookId, annotation)),
    update: (id: number, patch: Parameters<typeof platform.updateAnnotation>[1]) =>
      run(platform.updateAnnotation(id, patch)),
    async remove(id: number) {
      try {
        await platform.removeAnnotation(id);
        setAnnotations((all) => all.filter((annotation) => annotation.id !== id));
      } catch (error) {
        notify.error(error);
      }
    },
  };
}
