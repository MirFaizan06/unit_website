import { Command } from 'cmdk';
import { Check, ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { controlClass } from '@/components/forms/Field';
import { menuClass, menuHeadingClass, menuItemClass } from '@/components/ui/menu';
import { matchesSearch } from '@/features/taxonomy/search';
import { cn } from '@/lib/utils';

export type ComboboxGroup = { heading?: string; options: { id: string; name: string }[] };

type ComboboxProps = {
  id?: string;
  groups: ComboboxGroup[];
  /** The chosen option's id, or null. */
  value: string | null;
  /** Shown when the choice is not in the list, such as a typed college. */
  valueLabel?: string | null;
  placeholder: string;
  searchPlaceholder: string;
  onSelect: (id: string) => void;
  /** When given, the search text itself can be chosen. */
  onUseTyped?: (text: string) => void;
  typedLabel?: (text: string) => string;
  /** When given, a first entry removes the choice. */
  onClear?: () => void;
  clearLabel?: string;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string | undefined;
};

export function Combobox({
  groups,
  value,
  valueLabel,
  placeholder,
  searchPlaceholder,
  onSelect,
  onUseTyped,
  typedLabel,
  onClear,
  clearLabel,
  disabled = false,
  className,
  ...trigger
}: ComboboxProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const typed = search.trim().replace(/\s+/g, ' ');
  const visible = groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) => matchesSearch(option.name, search)),
    }))
    .filter((group) => group.options.length > 0);
  const label =
    groups.flatMap((group) => group.options).find((option) => option.id === value)?.name ??
    valueLabel;
  const exact = groups.some((group) =>
    group.options.some((option) => option.name.toLowerCase() === typed.toLowerCase()),
  );
  const canUseTyped = onUseTyped && typed.length >= 2 && typed.length <= 200 && !exact;

  function change(next: boolean) {
    setOpen(next);
    if (!next) setSearch('');
  }

  return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Trigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(controlClass, 'flex items-center justify-between gap-2', className)}
          {...trigger}
        >
          <span dir="auto" className={cn('truncate', !label && 'text-muted-foreground')}>
            {label ?? placeholder}
          </span>
          <ChevronDown aria-hidden className="size-4.5 shrink-0" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={12}
          onOpenAutoFocus={(event) => {
            // On a phone the keyboard would cover the list, so it waits for a tap on the search.
            if (!window.matchMedia?.('(pointer: coarse)').matches) return;
            event.preventDefault();
            // The list itself, so that arrow keys still work with a keyboard attached.
            (event.currentTarget as HTMLElement).querySelector<HTMLElement>('[cmdk-root]')?.focus();
          }}
          className={cn(menuClass, 'w-(--radix-popover-trigger-width) min-w-72 outline-none')}
        >
          <Command shouldFilter={false} label={searchPlaceholder} className="outline-none">
            <Command.Input
              dir="auto"
              value={search}
              onValueChange={setSearch}
              placeholder={searchPlaceholder}
              className="h-12 w-full border-b bg-transparent px-4 text-base outline-none placeholder:text-muted-foreground"
            />
            <Command.List className="max-h-[min(15.5rem,calc(var(--radix-popover-content-available-height)-3.5rem))] overflow-y-auto overscroll-contain p-1.5">
              {canUseTyped ? (
                <Command.Item
                  value="typed"
                  onSelect={() => {
                    onUseTyped(typed);
                    change(false);
                  }}
                  className={cn(
                    menuItemClass,
                    'font-semibold text-primary data-[selected=true]:bg-primary-soft',
                  )}
                >
                  {typedLabel?.(typed) ?? typed}
                </Command.Item>
              ) : null}
              {onClear && value !== null && typed === '' ? (
                <Command.Item
                  value="clear"
                  onSelect={() => {
                    onClear();
                    change(false);
                  }}
                  className={cn(
                    menuItemClass,
                    'text-muted-foreground data-[selected=true]:bg-accent',
                  )}
                >
                  {clearLabel}
                </Command.Item>
              ) : null}
              {visible.length === 0 && !canUseTyped ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {t('forms.noMatches')}
                </p>
              ) : null}
              {visible.map((group) => (
                <Command.Group
                  key={group.heading ?? 'all'}
                  heading={
                    group.heading ? (
                      <div className={menuHeadingClass}>{group.heading}</div>
                    ) : undefined
                  }
                >
                  {group.options.map((option) => (
                    <Command.Item
                      key={option.id}
                      value={option.id}
                      onSelect={() => {
                        onSelect(option.id);
                        change(false);
                      }}
                      className={cn(menuItemClass, 'data-[selected=true]:bg-accent')}
                    >
                      <span>
                        <bdi>{option.name}</bdi>
                      </span>
                      {option.id === value ? (
                        <Check aria-hidden className="size-4 shrink-0 text-primary" />
                      ) : null}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
