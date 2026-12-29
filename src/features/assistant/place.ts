import { t } from '@/i18n';
import type { Provider } from '@/services/platform';

/** Where text goes when this provider is asked, in words the reader can check. */
export function placeOf({ kind, settings, destination }: Provider): string {
  if (kind !== 'tool' || !settings.tool) return destination;
  return t(`tool.place.${settings.tool}`, { path: destination });
}
