import { en } from './en';

export type MessageKey = keyof typeof en;

/** Looks up a message and fills in `{name}` placeholders. */
export function t(key: MessageKey, values: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (match, name: string) =>
    String(values[name] ?? match),
  );
}
