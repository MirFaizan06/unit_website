import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { controlClass } from '@/components/forms/Field';
import { MIN_SEARCH } from './filters';

const DELAY = 350;

/** Waits for a pause in typing, so each keystroke is not its own request. */
export function SearchBox({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  const [applied, setApplied] = useState(value);
  // Follow the address when it changes elsewhere, such as the back button.
  if (value !== applied) {
    setApplied(value);
    setText(value);
  }
  const next = text.trim();
  const ready = next !== value && (next === '' || next.length >= MIN_SEARCH);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      setApplied(next);
      onSearch(next);
    }, DELAY);
    return () => clearTimeout(timer);
  }, [ready, next, onSearch]);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        setApplied(next);
        onSearch(next);
      }}
    >
      <label htmlFor="catalogue-search" className="mb-1.5 block text-sm font-semibold">
        {t('home.searchLabel')}
      </label>
      <input
        id="catalogue-search"
        type="search"
        dir="auto"
        maxLength={100}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t('home.searchPlaceholder')}
        className={controlClass}
      />
    </form>
  );
}
