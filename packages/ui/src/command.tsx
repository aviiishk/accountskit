'use client';
/* Adapted from the BoardUI command palette (https://boardui.com, MIT, see THIRD-PARTY-NOTICES.md): its structure on
   React Aria's Autocomplete, SearchField and Menu, the panel's place on the page and its entrance. */
import { CornerDownLeft, Search, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import {
  Autocomplete,
  Dialog,
  Header,
  Input,
  Menu,
  MenuItem,
  MenuSection,
  Modal,
  ModalOverlay,
  SearchField,
  useFilter,
} from 'react-aria-components';

export interface Command {
  id: string;
  label: string;
  /** Said beside the label, and searched too. */
  hint?: string;
  /** What a search compares with, when that is not the label. */
  text?: string;
  icon: LucideIcon;
  run: () => void;
}
/** A list with a search of its own, such as "Documents". */
export interface Find {
  id: string;
  label: string;
  icon: LucideIcon;
  run: (text: string) => void;
}
export default function CommandPalette({
  open,
  onClose,
  groups: given,
  find = [],
}: {
  open: boolean;
  onClose: () => void;
  groups: { title: string; items: Command[] }[];
  find?: Find[] | undefined;
}) {
  const [text, setText] = useState('');
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) setText(''); // it stays mounted, and the last search is not the start of the next
  }
  const typed = text.trim();
  const groups: { title: string; items: Command[] }[] = [
    ...given,
    {
      title: 'Look for it in',
      items:
        typed.length < 2
          ? []
          : find.map((f) => ({
              id: `find:${f.id}`,
              label: `${f.label}: “${typed}”`,
              text, // so that it matches whatever was typed
              icon: f.icon,
              run: () => f.run(typed),
            })),
    },
  ];
  const { contains } = useFilter({ sensitivity: 'base' });
  const all = new Map(groups.flatMap((g) => g.items).map((c) => [c.id, c]));
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(v) => !v && onClose()}
      isDismissable
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim px-4 pt-[12vh] transition-opacity duration-150 data-[entering]:opacity-0 data-[exiting]:opacity-0"
    >
      <Modal className="w-full max-w-[560px] transition-[opacity,translate,scale] duration-200 ease-ak data-[entering]:-translate-y-2.5 data-[entering]:scale-[0.97] data-[entering]:opacity-0 data-[exiting]:opacity-0">
        <Dialog
          aria-label="Search and commands"
          className="flex max-h-[min(520px,70dvh)] flex-col overflow-hidden rounded-md bg-canvas shadow-modal outline-none"
        >
          {/* React Aria empties the search box first. The key promises to close, so it closes. */}
          <div
            className="contents"
            onKeyDownCapture={(e) => {
              if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
              e.stopPropagation();
              onClose();
            }}
          >
            <Autocomplete filter={contains} inputValue={text} onInputChange={setText}>
              <SearchField
                aria-label="Search pages, tools and companies"
                autoFocus
                className="flex h-14 shrink-0 items-center gap-3 border-b border-hairline px-5"
              >
                <Search size={18} className="shrink-0 text-muted" aria-hidden />
                <Input
                  placeholder="Search or jump to"
                  spellCheck={false}
                  autoComplete="off"
                  className="h-full min-w-0 flex-1 bg-transparent text-base text-ink shadow-none! outline-none! [&::-webkit-search-cancel-button]:hidden"
                />
                <kbd className="rounded-[6px] border border-hairline px-1.5 py-0.5 font-sans text-caption text-muted">
                  Esc
                </kbd>
              </SearchField>
              <Menu
                aria-label="Results"
                onAction={(key) => {
                  onClose();
                  all.get(String(key))?.run();
                }}
                renderEmptyState={() => (
                  <p className="px-4 py-10 text-center text-sm text-muted">Nothing matches.</p>
                )}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 outline-none"
              >
                {groups
                  .filter((g) => g.items.length)
                  .map((g) => (
                    <MenuSection key={g.title} id={g.title} className="pb-1.5">
                      <Header className="px-3 pt-2.5 pb-1 text-caption font-bold text-muted">
                        {g.title}
                      </Header>
                      {g.items.map(({ id, label, hint, text: also, icon: Icon }) => (
                        <MenuItem
                          key={id}
                          id={id}
                          textValue={also ?? (hint ? `${label} ${hint}` : label)}
                          className="group flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-sm text-body shadow-none! outline-none! data-[focused]:bg-primary-light data-[focused]:text-primary-pressed"
                        >
                          <Icon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 truncate font-semibold">{label}</span>
                          {hint && <span className="truncate text-caption">{hint}</span>}
                          <CornerDownLeft
                            size={15}
                            className="opacity-0 group-data-[focused]:opacity-100"
                            aria-hidden
                          />
                        </MenuItem>
                      ))}
                    </MenuSection>
                  ))}
              </Menu>
            </Autocomplete>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
