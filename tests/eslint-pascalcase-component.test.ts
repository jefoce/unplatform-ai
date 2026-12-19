import { type Rule, RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, it } from 'vitest'

import rule from '../eslint-rules/pascalcase-component.mjs'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  },
})

tester.run('pascalcase-component', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'exports a named function component with the file name',
      filename: 'src/features/history/HistoryRow.tsx',
      code: 'export function HistoryRow() { return <div /> }',
    },
    {
      name: 'exports a const component with the file name',
      filename: 'src/ui/Button.tsx',
      code: 'export const Button = () => <button />',
    },
    {
      name: 'exports a locally declared component by name',
      filename: 'src/ui/Chip.tsx',
      code: `function Chip() {
  return <span />
}
export { Chip }`,
    },
    {
      name: 'exports a default component with the file name',
      filename: 'src/app/Home.tsx',
      code: 'export default function Home() { return <main /> }',
    },
    {
      name: 'ignores a lowercase file name',
      filename: 'src/app/page.tsx',
      code: 'export function Home() { return <main /> }',
    },
    {
      name: 'ignores a non-tsx file',
      filename: 'src/core/constants.ts',
      code: 'export const VALUE = 1',
    },
    {
      name: 'skips the legacy naming allowlist',
      filename: 'src/features/generator/generate/ToolBarOptionChips.tsx',
      code: 'export function blurLabel() { return "blur" }',
    },
  ],
  invalid: [
    {
      name: 'rejects a different component name',
      filename: 'src/features/history/HistoryRow.tsx',
      code: 'export function Row() { return <div /> }',
      errors: [{ messageId: 'name' }],
    },
    {
      name: 'rejects a different default component name',
      filename: 'src/features/history/HistoryRow.tsx',
      code: 'export default function Row() { return <div /> }',
      errors: [{ messageId: 'name' }],
    },
    {
      name: 'rejects a file without the named export',
      filename: 'src/ui/Button.tsx',
      code: 'export const BUTTON_CLASSES = "button"',
      errors: [{ messageId: 'name' }],
    },
    {
      name: 'rejects an aliased export',
      filename: 'src/ui/Button.tsx',
      code: `function PrimaryButton() {
  return <button />
}
export { PrimaryButton as Button }`,
      errors: [{ messageId: 'name' }],
    },
  ],
})
