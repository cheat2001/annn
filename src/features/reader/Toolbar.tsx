import { Ellipsis } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { IconButton } from '@/components/ui/Button';
import { t } from '@/i18n';
import { useSettings } from '@/stores/settings';
import { SHORTCUTS } from './shortcuts';
import { TOOLS, type Tool } from './tools';

interface Props {
  /** The panel that is open. */
  open: string | null;
  /** Whether this place has a bookmark. */
  marked: boolean;
  more: boolean;
  onMore(open: boolean): void;
  onTool(tool: Tool): void;
}

/** A few tools with buttons of their own, and one menu with all the others. */
export function Toolbar({ open, marked, more, onMore, onTool }: Props) {
  const shown = useSettings((state) => state.toolbar.shown);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLSpanElement>(null);
  const rest = TOOLS.filter(({ name }) => !shown.includes(name));
  const name = (tool: (typeof TOOLS)[number]) =>
    t(tool.name === 'bookmark' && marked ? 'bookmark.remove' : tool.label);
  const filled = (tool: Tool) =>
    tool === 'bookmark' && marked ? 'fill-lamp text-lamp' : '';

  // For the keyboard: into the menu when it opens, and back to its button when it closes.
  useEffect(() => {
    if (!more) return;
    const from = button.current;
    menu.current?.querySelector('button')?.focus();
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost) from?.querySelector('button')?.focus();
    };
  }, [more]);

  return (
    <>
      {TOOLS.filter(({ name }) => shown.includes(name)).map((tool) => (
        <IconButton
          key={tool.name}
          label={name(tool)}
          active={tool.panel && open === tool.name}
          onClick={() => onTool(tool.name)}
        >
          <tool.icon size={18} aria-hidden="true" className={filled(tool.name)} />
        </IconButton>
      ))}
      {rest.length > 0 && (
        <span ref={button} className="relative">
          <IconButton
            label={t('toolbar.more')}
            aria-expanded={more}
            onClick={() => onMore(!more)}
          >
            <Ellipsis size={18} aria-hidden="true" />
          </IconButton>
          {more && (
            <>
              <span
                aria-hidden="true"
                className="fixed inset-0 z-40"
                onClick={() => onMore(false)}
              />
              <div
                ref={menu}
                role="group"
                aria-label={t('toolbar.more')}
                className="absolute top-full right-0 z-40 mt-1 w-64 rounded-panel border border-line bg-surface p-1.5 text-ink shadow-panel"
              >
                {rest.map((tool) => (
                  <button
                    key={tool.name}
                    type="button"
                    onClick={() => {
                      onMore(false);
                      onTool(tool.name);
                    }}
                    className="flex w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm hover:bg-line/50"
                  >
                    <tool.icon
                      size={17}
                      aria-hidden="true"
                      className={filled(tool.name) || 'text-ink-soft'}
                    />
                    <span className="flex-1">{name(tool)}</span>
                    <kbd aria-hidden="true" className="font-sans text-xs text-ink-soft">
                      {SHORTCUTS.find(({ action }) => action === tool.name)?.shown}
                    </kbd>
                  </button>
                ))}
              </div>
            </>
          )}
        </span>
      )}
    </>
  );
}
