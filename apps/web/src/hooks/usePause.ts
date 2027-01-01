import { useEffect, useState } from 'react';

/** Follows a value once it has stopped changing, so each keystroke is not its own request. */
export function usePause<T>(value: T, delay = 350) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
