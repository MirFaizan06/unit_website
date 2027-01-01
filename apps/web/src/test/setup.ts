import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { i18n } from '@/i18n';

window.scrollTo = vi.fn();
// Patient enough for a busy computer. A passing test is no slower.
configure({ asyncUtilTimeout: 8000 });
// jsdom has no layout, so it lacks these. The dropdowns call them.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.scrollIntoView = () => undefined;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
});
afterEach(cleanup);
