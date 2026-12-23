import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'node_modules',
    'coverage',
    'backend',
    'public/mockServiceWorker.js',
    '**/*.min.js',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Le code existant utilise massivement `any` (payloads Supabase, réponses IA).
      // On le conserve visible en warning sans bloquer le lint.
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
        destructuredArrayIgnorePattern: '^_',
      }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'react-refresh/only-export-components': 'warn',
    },
  },
  {
    // Les fichiers de test et mocks ne sont pas des composants React à hot-reload.
    files: ['**/*.test.{ts,tsx}', '**/__tests__/**', '**/__mocks__/**', 'src/test/**'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
