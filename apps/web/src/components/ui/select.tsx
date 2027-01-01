import { Check, ChevronDown } from 'lucide-react';
import { Select as Radix } from 'radix-ui';
import { controlClass } from '@/components/forms/Field';
import type { ComboboxGroup } from '@/components/ui/combobox';
import { menuClass, menuHeadingClass, menuItemClass } from '@/components/ui/menu';
import { cn } from '@/lib/utils';

// The list does not accept an empty value, which is what "no choice" is everywhere else.
const NONE = '-none-';

type SelectProps = {
  id?: string;
  /** Given when a plain form reads the choice. */
  name?: string;
  groups: ComboboxGroup[];
  /** The chosen option's id. Empty means nothing is chosen. */
  value?: string;
  defaultValue?: string;
  onSelect?: (id: string) => void;
  placeholder?: string;
  /** When given, a first entry removes the choice. */
  clearLabel?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string | undefined;
};

/** A short list to pick from. Long lists use the Combobox, which can be searched. */
export function Select({
  name,
  groups,
  value,
  defaultValue,
  onSelect,
  placeholder,
  clearLabel,
  ...trigger
}: SelectProps) {
  const item = (id: string, label: string) => (
    <Radix.Item
      key={id}
      value={id}
      className={cn(
        menuItemClass,
        'data-highlighted:bg-accent',
        id === NONE && 'text-muted-foreground',
      )}
    >
      <Radix.ItemText>
        <bdi>{label}</bdi>
      </Radix.ItemText>
      <Radix.ItemIndicator>
        <Check aria-hidden className="size-4 shrink-0 text-primary" />
      </Radix.ItemIndicator>
    </Radix.Item>
  );
  return (
    <Radix.Root
      {...(name ? { name } : {})}
      // Clearing a form must not undo a choice its page keeps, so that list joins no form.
      {...(value === undefined ? {} : { value, form: NONE })}
      {...(defaultValue === undefined ? {} : { defaultValue })}
      onValueChange={(next) => onSelect?.(next === NONE ? '' : next)}
    >
      <Radix.Trigger
        className={cn(
          controlClass,
          'flex items-center justify-between gap-2 data-placeholder:text-muted-foreground',
        )}
        {...trigger}
      >
        <span className="truncate">
          <Radix.Value placeholder={placeholder} />
        </span>
        <ChevronDown aria-hidden className="size-4.5 shrink-0 text-foreground" />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          position="popper"
          sideOffset={4}
          collisionPadding={12}
          className={cn(
            menuClass,
            'max-h-[min(18.5rem,var(--radix-select-content-available-height))] w-(--radix-select-trigger-width) min-w-48',
          )}
        >
          <Radix.Viewport className="p-1.5">
            {clearLabel && value ? item(NONE, clearLabel) : null}
            {groups.map((group, index) => (
              <Radix.Group key={group.heading ?? index}>
                {group.heading ? (
                  <Radix.Label className={menuHeadingClass}>{group.heading}</Radix.Label>
                ) : null}
                {group.options.map((option) => item(option.id, option.name))}
              </Radix.Group>
            ))}
          </Radix.Viewport>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
