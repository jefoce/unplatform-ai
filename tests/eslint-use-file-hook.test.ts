import { type Rule, RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, it } from 'vitest'

import rule from '../eslint-rules/use-file-hook.mjs'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  },
})

tester.run('use-file-hook', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'exports a named hook function',
      filename: 'src/features/studio/use-studio.ts',
      code: 'export function useStudio() { return 1 }',
    },
    {
      name: 'exports a const arrow hook',
      filename: 'src/features/studio/use-studio.ts',
      code: 'export const useStudio = () => 1',
    },
    {
      name: 'exports a default named hook',
      filename: 'src/features/studio/use-studio.ts',
      code: 'export default function useStudio() { return 1 }',
    },
    {
      name: 'keeps helper exports beside the hook',
      filename: 'src/features/studio/use-studio.ts',
      code: `export function helper() { return 1 }
export function useStudio() { return helper() }`,
    },
    {
      name: 'ignores a non use file',
      filename: 'src/features/studio/studio.tsx',
      code: 'export function helper() { return <div /> }',
    },
    {
      name: 'skips the legacy use-file-hook allowlist',
      filename: 'src/features/tools/mask/use-mask-areas-save.ts',
      code: 'export async function saveMaskAreas() { return 1 }',
    },
  ],
  invalid: [
    {
      name: 'rejects a use file without a hook export',
      filename: 'src/features/studio/use-studio.ts',
      code: 'export function helper() { return 1 }',
      errors: [{ messageId: 'hook' }],
    },
    {
      name: 'rejects a store const as the hook export',
      filename: 'src/features/studio/use-studio.ts',
      code: 'export const useStudioStore = create(() => ({ open: false }))',
      errors: [{ messageId: 'hook' }],
    },
    {
      name: 'rejects JSX inside a use file',
      filename: 'src/features/studio/use-studio.tsx',
      code: 'export function useStudio() { return <div /> }',
      errors: [{ messageId: 'jsx' }],
    },
  ],
})
