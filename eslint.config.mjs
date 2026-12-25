import stylistic from '@stylistic/eslint-plugin'
import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import prettier from 'eslint-config-prettier/flat'
import betterTailwind from 'eslint-plugin-better-tailwindcss'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import sonarjs from 'eslint-plugin-sonarjs'
import unicorn from 'eslint-plugin-unicorn'
import tseslint from 'typescript-eslint'

import callbackProps from './eslint-rules/callback-props.mjs'
import envAllowlist from './eslint-rules/env-allowlist.mjs'
import featureFolderNames from './eslint-rules/feature-folder-names.mjs'
import inlineHookCallbacks from './eslint-rules/inline-hook-callbacks.mjs'
import noCustomPresetLiteral from './eslint-rules/no-custom-preset-literal.mjs'
import noDashedBorders from './eslint-rules/no-dashed-borders.mjs'
import paddingAroundFunctions from './eslint-rules/padding-around-functions.mjs'
import pascalcaseComponent from './eslint-rules/pascalcase-component.mjs'
import preferIsEmpty from './eslint-rules/prefer-is-empty.mjs'
import onePublicComponent from './eslint-rules/one-public-component.mjs'
import useFileHook from './eslint-rules/use-file-hook.mjs'
import {
  INLINE_FUNCTION_SELECTORS,
  MODULE_SELECTORS,
  OBJECT_FUNCTION_SELECTOR,
  PROPS_SELECTOR,
  SECRET_SELECTORS,
  SERVER_SELECTORS,
  SHARED_SELECTORS,
  TYPE_SELECTORS,
  UNION_SELECTORS,
  restrict,
} from './eslint-rules/selectors.mjs'

const localPlugin = {
  rules: {
    'callback-props': callbackProps,
    'env-allowlist': envAllowlist,
    'feature-folder-names': featureFolderNames,
    'inline-hook-callbacks': inlineHookCallbacks,
    'no-custom-preset-literal': noCustomPresetLiteral,
    'no-dashed-borders': noDashedBorders,
    'padding-around-functions': paddingAroundFunctions,
    'pascalcase-component': pascalcaseComponent,
    'prefer-is-empty': preferIsEmpty,
    'one-public-component': onePublicComponent,
    'use-file-hook': useFileHook,
  },
}

// A raw record write skips the record lock unless the caller already holds it.
const SAVE_WRITE_PATTERN = {
  group: [
    '@/server/repos/generations',
    '@/server/repos/images',
    '**/repos/generations',
    '**/repos/images',
  ],
  importNames: ['saveGeneration', 'saveImage'],
  message: 'Write through updateGeneration/updateImage so the read and save share the lock.',
}

const restrictedImports = (patterns = []) => {
  return [
    'error',
    {
      paths: [
        { name: 'lodash', message: 'Use lodash-es named imports.' },
        { name: 'next/image', message: 'Posters and thumbs use <img>. See AGENTS.md.' },
      ],
      patterns: [
        { group: ['@tauri-apps/*'], message: 'Only src/lib/platform/desktop.ts imports Tauri.' },
        ...patterns,
      ],
    },
  ]
}

const NODE_GLOBALS = {
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  Buffer: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  WebAssembly: 'readonly',
  atob: 'readonly',
  btoa: 'readonly',
  clearInterval: 'readonly',
  clearTimeout: 'readonly',
  console: 'readonly',
  crypto: 'readonly',
  fetch: 'readonly',
  global: 'readonly',
  globalThis: 'readonly',
  performance: 'readonly',
  process: 'readonly',
  queueMicrotask: 'readonly',
  setInterval: 'readonly',
  setTimeout: 'readonly',
  structuredClone: 'readonly',
}

// Fresh records and callers that already hold withLock may write their own record.
const SAVE_WRITE_FILES = [
  'src/server/repos/**/*.ts',
  'src/server/edits/detach.ts',
  'src/server/edits/record-summary.ts',
  'src/server/services/create-generation.ts',
  'src/server/services/image-create.ts',
  'src/server/services/image-actions.ts',
  'src/server/jobs/download-queue.ts',
  'src/server/editor/export.ts',
  'src/server/jobs/generation-actions.ts',
  'src/server/jobs/image-record.ts',
  'src/server/jobs/image-run.ts',
  'src/server/jobs/reconcile.ts',
  'src/server/jobs/run-submit.ts',
  'src/server/jobs/submit-record.ts',
  'src/server/jobs/tool-item-build.ts',
  'src/server/jobs/tool-item-image.ts',
  'src/server/jobs/tool-item-video.ts',
]

export default defineConfig([
  ...nextVitals,
  ...nextTs,

  // Every TS file in the app and tests
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    plugins: {
      '@stylistic': stylistic,
      'simple-import-sort': simpleImportSort,
      sonarjs,
      unicorn,
      'better-tailwindcss': betterTailwind,
    },
    settings: {
      'better-tailwindcss': {
        entryPoint: 'src/app/globals.css',
        callees: ['cn', 'clsx'],
        variables: [['_CLASSES$', [{ match: 'strings' }]]],
      },
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Imports
      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            ['^\\u0000'],
            ['^node:'],
            ['^react$', '^react-dom', '^next', '^@?\\w'],
            ['^@/'],
            ['^\\.\\.', '^\\.'],
          ],
        },
      ],
      'simple-import-sort/exports': 'error',
      'import/first': 'error',
      'import/newline-after-import': 'error',
      'import/no-duplicates': ['error', { 'prefer-inline': true }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-restricted-imports': restrictedImports(),

      // Layers and cycles live in .dependency-cruiser.cjs

      // TypeScript
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/prefer-nullish-coalescing': 'error',
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/no-confusing-void-expression': 'error',
      '@typescript-eslint/max-params': ['error', { max: 2 }],
      '@typescript-eslint/no-deprecated': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        { allowString: false, allowNumber: false, allowNullableObject: true },
      ],
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'variable',
          types: ['boolean'],
          format: ['PascalCase'],
          prefix: ['is', 'has', 'can', 'should', 'did'],
        },
        {
          selector: 'parameter',
          types: ['boolean'],
          format: ['PascalCase'],
          prefix: ['is', 'has', 'can', 'should', 'did'],
        },
        { selector: 'typeLike', format: ['PascalCase'] },
        {
          selector: 'variable',
          modifiers: ['const'],
          format: ['PascalCase'],
          filter: { regex: '^[A-Z][a-z]', match: true },
        },
        {
          selector: 'variable',
          modifiers: ['const', 'global'],
          format: ['UPPER_CASE', 'camelCase'],
          filter: { regex: '^(?![A-Z][a-z])(?!.*Schema$)', match: true },
        },
      ],

      // Plain JS
      eqeqeq: ['error', 'always'],
      'no-nested-ternary': 'error',
      'no-implicit-coercion': 'error',
      'no-else-return': ['error', { allowElseIf: false }],
      'object-shorthand': 'error',
      'prefer-template': 'error',
      'no-param-reassign': 'error',
      'no-promise-executor-return': 'error',

      // Size and nesting
      'max-depth': ['error', 3],
      'max-nested-callbacks': ['error', 3],
      complexity: ['error', 10],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],

      // React
      'react/function-component-definition': [
        'error',
        {
          namedComponents: 'function-declaration',
          unnamedComponents: 'arrow-function',
        },
      ],
      'react/jsx-no-useless-fragment': ['error', { allowExpressions: true }],
      'react/self-closing-comp': 'error',
      'react/jsx-boolean-value': 'error',
      'react/jsx-curly-brace-presence': ['error', { props: 'never', children: 'never' }],
      'react/no-array-index-key': 'warn',
      // Inline JSX functions are banned per layer by INLINE_FUNCTION_SELECTORS.
      'react/jsx-no-bind': 'off',
      'react/jsx-max-depth': ['error', { max: 6 }],
      'react/hook-use-state': 'error',
      'react-hooks/exhaustive-deps': 'error',

      // Project rules from AGENTS.md live in the per-layer blocks below.

      // Unicorn, selected rules only
      'unicorn/consistent-function-scoping': 'error',
      'unicorn/no-lonely-if': 'error',
      'unicorn/no-negated-condition': 'error',
      'unicorn/no-useless-undefined': 'error',
      'unicorn/no-for-each': 'error',
      'unicorn/no-for-loop': 'error',
      'unicorn/prefer-array-find': 'error',
      'unicorn/prefer-array-some': 'error',
      'unicorn/prefer-array-flat-map': 'error',
      'unicorn/prefer-at': 'error',
      'unicorn/prefer-node-protocol': 'error',
      'unicorn/prefer-string-replace-all': 'error',
      'unicorn/throw-new-error': 'error',
      'unicorn/error-message': 'error',
      'unicorn/no-abusive-eslint-disable': 'error',
      'unicorn/filename-case': ['error', { cases: { kebabCase: true, pascalCase: true } }],

      // SonarJS
      'sonarjs/cognitive-complexity': ['error', 12],
      'sonarjs/no-identical-functions': 'error',

      // Tailwind
      'better-tailwindcss/no-unknown-classes': ['error', { detectComponentClasses: true }],
      'better-tailwindcss/no-conflicting-classes': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-deprecated-classes': 'error',
      'better-tailwindcss/enforce-shorthand-classes': 'error',
      'better-tailwindcss/enforce-canonical-classes': 'error',
      'better-tailwindcss/no-unnecessary-whitespace': 'error',
      'better-tailwindcss/no-restricted-classes': [
        'error',
        {
          restrict: [
            {
              pattern: '\\[#[0-9a-fA-F]{3,8}\\]',
              message: 'Use a color token from @theme.',
            },
            {
              pattern: '\\[(rgb|rgba|hsl|hsla)\\(',
              message: 'Use a color token from @theme.',
            },
            {
              pattern:
                '^(m|mx|my|mt|mr|mb|ml|p|px|py|pt|pr|pb|pl|gap|gap-x|gap-y|w|h|size|min-w|max-w|min-h|max-h|top|right|bottom|left|inset|inset-x|inset-y|translate-x|translate-y|text|rounded|rounded-[trbl]{1,2}|backdrop-blur)-\\[\\d+(\\.\\d+)?px\\]$',
              message: 'Use the Tailwind scale or a @theme token.',
            },
          ],
        },
      ],
      // Prettier's Tailwind plugin owns class order and wrapping
      'better-tailwindcss/enforce-consistent-class-order': 'off',
      'better-tailwindcss/enforce-consistent-line-wrapping': 'off',
    },
  },

  // Project rules compose per layer. Later blocks override earlier ones for the same files.
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        SECRET_SELECTORS,
        TYPE_SELECTORS,
      ),
    },
  },
  {
    // Shared unions live in core and the platform bridge, next to their data.
    files: ['src/core/**/*.{ts,tsx}', 'src/lib/platform/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        SECRET_SELECTORS,
        TYPE_SELECTORS,
        UNION_SELECTORS,
      ),
    },
  },
  {
    // Preset literal checks would flag the data files themselves.
    files: ['src/core/presets/**'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        TYPE_SELECTORS,
        UNION_SELECTORS,
      ),
    },
  },
  {
    // Custom preset ids are built and identified only inside core/presets.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/core/presets/**'],
    plugins: { local: localPlugin },
    rules: {
      'local/no-custom-preset-literal': 'error',
    },
  },
  {
    // Borders stay solid. Empty slots use the glass control fill.
    files: ['src/**/*.{ts,tsx}'],
    plugins: { local: localPlugin },
    rules: {
      'local/no-dashed-borders': 'error',
    },
  },
  {
    files: ['src/server/**/*.ts'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        SECRET_SELECTORS,
        SERVER_SELECTORS,
        TYPE_SELECTORS,
      ),
    },
  },
  {
    // Raw record writes live in the repos and the callers that already hold the lock.
    files: ['src/server/**/*.ts'],
    ignores: ['src/server/repos/**/*.ts'],
    rules: {
      'no-restricted-imports': restrictedImports([SAVE_WRITE_PATTERN]),
    },
  },
  {
    files: SAVE_WRITE_FILES,
    rules: {
      'no-restricted-imports': restrictedImports(),
    },
  },
  {
    // Secrets code reads process.env directly.
    files: ['src/server/secrets/**'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        SERVER_SELECTORS,
        TYPE_SELECTORS,
      ),
    },
  },
  {
    // The keychain lazily loads its native module, the one allowed dynamic import.
    files: ['src/server/secrets/keychain.ts'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        TYPE_SELECTORS,
      ),
    },
  },
  {
    // Next route handlers take { params }, so drop only the props selector.
    // SECRET_SELECTORS stays: the old block dropped it by accident.
    files: ['src/app/api/**/route.ts'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        SECRET_SELECTORS,
        TYPE_SELECTORS,
      ),
    },
  },
  {
    // No functions as object properties inside components.
    files: ['src/features/**/*.tsx', 'src/ui/**/*.tsx'],
    rules: {
      'no-restricted-syntax': restrict(
        SHARED_SELECTORS,
        MODULE_SELECTORS,
        PROPS_SELECTOR,
        SECRET_SELECTORS,
        OBJECT_FUNCTION_SELECTOR,
        INLINE_FUNCTION_SELECTORS,
        TYPE_SELECTORS,
      ),
    },
  },

  // Engine worker modules run outside the TypeScript build, so they need the same size caps.
  {
    files: ['src/server/tools/**/*.mjs'],
    languageOptions: {
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
      globals: NODE_GLOBALS,
    },
    plugins: { sonarjs },
    rules: {
      'max-depth': ['error', 3],
      'max-nested-callbacks': ['error', 3],
      complexity: ['error', 10],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'sonarjs/cognitive-complexity': ['error', 12],
    },
  },

  // Exceptions
  {
    files: ['src/lib/platform/desktop.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/features/**', 'src/ui/**', 'src/lib/**', 'src/core/**'],
    rules: { 'no-console': 'error' },
  },
  {
    // Exported functions declare their return type outside components.
    files: ['src/core/**/*.{ts,tsx}', 'src/server/**/*.{ts,tsx}', 'src/lib/**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/explicit-module-boundary-types': 'error' },
  },
  {
    // Server-sized /api/thumbs and /api/media sources use <img> intentionally in these components.
    // next/image stays banned elsewhere and every other image keeps the no-img-element rule.
    files: [
      'src/ui/RetryImage.tsx',
      'src/ui/MediaImage.tsx',
      'src/features/player/LazyVideoPlayer.tsx',
      'src/features/generator/generate/BlurPreviewLayer.tsx',
      'src/features/tools/mask/MaskLayerReference.tsx',
      'src/features/tools/mask/RectRefThumb.tsx',
      'src/features/tools/grade/GradeStageMedia.tsx',
      'src/features/history/list/JobRow.tsx',
      'src/features/tools/mask/MaskAreaBrush.tsx',
      'src/features/history/list/FocusBandOverlay.tsx',
      'src/features/media-picker/tool-input/ToolBarInput.tsx',
    ],
    rules: { '@next/next/no-img-element': 'off' },
  },
  {
    // Tests pass arbitrary fixture arguments, leave promises asserted later unawaited and use raw
    // syntax the app rules forbid. See docs/ARCHITECTURE.md "Lint and test exemptions".
    files: ['tests/**'],
    rules: {
      '@typescript-eslint/max-params': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      'no-restricted-syntax': 'off',
    },
  },
  {
    files: ['scripts/**/*.mjs', '*.config.{js,mjs,ts}'],
    ...tseslint.configs.disableTypeChecked,
  },

  prettier,

  // Blank-line grouping. After prettier, which turns some of these off.
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    plugins: { local: localPlugin },
    rules: {
      'local/padding-around-functions': 'error',
      'arrow-body-style': ['error', 'always'],
      curly: ['error', 'all'],
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: 'directive', next: '*' },
        { blankLine: 'always', prev: 'import', next: '*' },
        { blankLine: 'any', prev: 'import', next: 'import' },
        { blankLine: 'always', prev: ['const', 'let'], next: '*' },
        {
          blankLine: 'any',
          prev: ['singleline-const', 'singleline-let'],
          next: ['singleline-const', 'singleline-let'],
        },
        { blankLine: 'any', prev: 'singleline-export', next: 'singleline-export' },
        {
          blankLine: 'always',
          prev: '*',
          next: ['if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'return'],
        },
        {
          blankLine: 'always',
          prev: '*',
          next: [
            'function',
            'class',
            'type',
            'interface',
            'multiline-const',
            'multiline-let',
            'multiline-expression',
            'multiline-export',
          ],
        },
        {
          blankLine: 'always',
          prev: [
            'block-like',
            'multiline-const',
            'multiline-let',
            'multiline-expression',
            'multiline-export',
            'type',
            'interface',
          ],
          next: '*',
        },
      ],
      '@stylistic/padded-blocks': ['error', 'never'],
      '@stylistic/lines-between-class-members': [
        'error',
        'always',
        { exceptAfterSingleLine: true },
      ],
      '@stylistic/lines-around-comment': [
        'error',
        {
          beforeBlockComment: true,
          allowBlockStart: true,
          allowObjectStart: true,
          allowArrayStart: true,
        },
      ],
    },
  },

  {
    // Callback props stay on props, or use a handle<Action> created in the component.
    // A function used only by one hook call is written inline in that call.
    files: ['src/**/*.tsx', 'src/**/use-*.ts'],
    rules: {
      'local/callback-props': 'error',
      'local/inline-hook-callbacks': 'error',
    },
  },
  {
    files: ['src/**/*.tsx'],
    plugins: { local: localPlugin },
    rules: { 'local/one-public-component': 'error' },
  },

  {
    // File naming and env access stay inside the project conventions.
    files: ['src/**/*.{ts,tsx,mjs}'],
    plugins: { local: localPlugin },
    rules: {
      'local/env-allowlist': 'error',
      'local/feature-folder-names': 'error',
      'local/pascalcase-component': 'error',
      'local/prefer-is-empty': 'error',
      'local/use-file-hook': 'error',
    },
  },

  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'docs/**',
    'pack-repo/**',
    'src-tauri/**',
    'node_modules/**',
  ]),
])
