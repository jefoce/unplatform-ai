import { type Rule, RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, it } from 'vitest'

import rule from '../eslint-rules/feature-folder-names.mjs'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  },
})

tester.run('feature-folder-names', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'allows a feature module at the feature root',
      filename: 'src/features/history/history-row.ts',
      code: 'export const row = 1',
    },
    {
      name: 'allows a file whose name is components',
      filename: 'src/features/history/components.ts',
      code: 'export const components = 1',
    },
    {
      name: 'allows a forbidden folder name outside features',
      filename: 'src/core/utils/format.ts',
      code: 'export const format = 1',
    },
    {
      name: 'allows a feature other folder',
      filename: 'src/features/history/actions/select.ts',
      code: 'export const select = 1',
    },
  ],
  invalid: [
    {
      name: 'rejects a components folder',
      filename: 'src/features/generator/components/Foo.tsx',
      code: 'export const foo = 1',
      errors: [{ messageId: 'folder', data: { folder: 'components' } }],
    },
    {
      name: 'rejects a hooks folder',
      filename: 'src/features/generator/hooks/use-foo.ts',
      code: 'export const foo = 1',
      errors: [{ messageId: 'folder', data: { folder: 'hooks' } }],
    },
    {
      name: 'rejects a utils folder',
      filename: 'src/features/generator/utils/foo.ts',
      code: 'export const foo = 1',
      errors: [{ messageId: 'folder', data: { folder: 'utils' } }],
    },
    {
      name: 'rejects a helpers folder',
      filename: 'src/features/generator/helpers/foo.ts',
      code: 'export const foo = 1',
      errors: [{ messageId: 'folder', data: { folder: 'helpers' } }],
    },
    {
      name: 'rejects a types folder',
      filename: 'src/features/generator/types/foo.ts',
      code: 'export const foo = 1',
      errors: [{ messageId: 'folder', data: { folder: 'types' } }],
    },
    {
      name: 'rejects a nested forbidden folder',
      filename: 'src/features/generator/generate/components/Foo.tsx',
      code: 'export const foo = 1',
      errors: [{ messageId: 'folder', data: { folder: 'components' } }],
    },
  ],
})
