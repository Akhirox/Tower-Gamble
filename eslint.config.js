import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Architecture rule: core/ and data/ are pure logic, no Three.js or DOM.
    files: ['src/core/**/*.ts', 'src/data/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three', 'three/*'],
              message: 'core/ et data/ ne doivent pas importer Three.js.',
            },
            {
              group: ['**/render/**', '**/ui/**', '**/audio/**'],
              message: 'core/ ne dépend pas des couches de présentation.',
            },
          ],
        },
      ],
    },
  },
  prettier,
);
