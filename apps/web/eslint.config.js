import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      // Physical left/right classes break the Urdu layout. Use ms-/me-/ps-/pe-/start-/end-.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'Literal[value=/(^|\\s|:)-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r)-|(^|\\s|:)text-(left|right)(\\s|$)/]',
          message: 'Use logical classes (ms-, me-, ps-, pe-, start-, end-, text-start).',
        },
      ],
    },
  },
);
