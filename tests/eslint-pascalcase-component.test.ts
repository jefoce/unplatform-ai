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
      name: 'ignores the option chips helper module',
      filename: 'src/features/generator/generate/tool-bar-option-chips.tsx',
      code: 'export function blurLabel() { return "blur" }',
    },
    {
      name: 'ignores a lowercase JSX helper module with camelCase exports',
      filename: 'src/features/tools/tool-sources.tsx',
      code: `export interface ToolSourcesProps {
  label: string
}
export function toolSourceLabel() { return <span /> }`,
    },
    {
      name: 'ignores an App Router page file',
      filename: 'src/app/tools/page.tsx',
      code: 'export default function ToolsPage() { return <main /> }',
    },
    {
      name: 'ignores an App Router layout file',
      filename: 'src/app/layout.tsx',
      code: 'export default function RootLayout() { return <html /> }',
    },
    {
      name: 'ignores a hook file named use-something.ts',
      filename: 'src/features/studio/use-studio.ts',
      code: 'export function useStudio() { return 1 }',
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
    {
      name: 'rejects a kebab-case file exporting a component',
      filename: 'src/features/tools/mask/edit-mode.tsx',
      code: 'export function MaskEditMode() { return <div /> }',
      errors: [{ messageId: 'filename', data: { name: 'MaskEditMode' } }],
    },
    {
      name: 'rejects a kebab-case file default exporting a component',
      filename: 'src/features/settings/storage-section.tsx',
      code: 'export default function StorageSection() { return <section /> }',
      errors: [{ messageId: 'filename', data: { name: 'StorageSection' } }],
    },
    {
      name: 'rejects a lowercase file re-exporting a local component',
      filename: 'src/features/models/model-row.tsx',
      code: `function ModelRow() {
  return <div />
}
export { ModelRow }`,
      errors: [{ messageId: 'filename', data: { name: 'ModelRow' } }],
    },
    {
      name: 'rejects a kebab-case file with a forwardRef component',
      filename: 'src/features/models/download-dialog.tsx',
      code: `export const DownloadDialog = forwardRef(function DownloadDialog(props, ref) {
  return <div ref={ref} />
})`,
      errors: [{ messageId: 'filename', data: { name: 'DownloadDialog' } }],
    },
  ],
})
