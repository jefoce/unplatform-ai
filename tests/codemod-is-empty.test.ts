import { describe, expect, it } from 'vitest'

import { transformIsEmpty } from '../scripts/codemod-is-empty.mjs'

describe('codemod-is-empty transforms', () => {
  it('rewrites a zero check and adds the import', () => {
    const result = transformIsEmpty('export const isBlank = items.length === 0\n', 'sample.ts')

    expect(result.count).toBe(1)

    expect(result.code).toBe(
      "import { isEmpty } from 'lodash-es'\n\nexport const isBlank = isEmpty(items)\n",
    )
  })

  it('rewrites non-zero and positive checks with negation', () => {
    const result = transformIsEmpty(
      'export const isFilled = items.length !== 0 && items.length > 0\n',
      'sample.ts',
    )

    expect(result.count).toBe(2)

    expect(result.code).toBe(
      "import { isEmpty } from 'lodash-es'\n\nexport const isFilled = !isEmpty(items) && !isEmpty(items)\n",
    )
  })

  it('extends an existing lodash-es import in sorted order', () => {
    const result = transformIsEmpty(
      "import { clamp, isNil } from 'lodash-es'\n\nexport const isFilled = isNil(ids) || ids.length !== 0 || clamp(ids.length, 0, 3) === 0\n",
      'sample.ts',
    )

    expect(result.count).toBe(1)

    expect(result.code).toBe(
      "import { clamp, isEmpty, isNil } from 'lodash-es'\n\nexport const isFilled = isNil(ids) || !isEmpty(ids) || clamp(ids.length, 0, 3) === 0\n",
    )
  })

  it('reuses an existing isEmpty import', () => {
    const result = transformIsEmpty(
      "import { isEmpty, isNil } from 'lodash-es'\n\nexport const isBlank = isNil(items) || items.length === 0\n",
      'sample.ts',
    )

    expect(result.count).toBe(1)

    expect(result.code).toBe(
      "import { isEmpty, isNil } from 'lodash-es'\n\nexport const isBlank = isNil(items) || isEmpty(items)\n",
    )
  })

  it('leaves non-matching length checks untouched', () => {
    const source = [
      'export const a = items.length === 4',
      'export const b = items.length !== 4',
      'export const c = items.length > 1',
      'export const d = length === 0',
      'export const e = items?.length === 0',
      'export const f = first.length + second.length > 0',
      '',
    ].join('\n')

    const result = transformIsEmpty(source, 'sample.ts')

    expect(result.count).toBe(0)
    expect(result.code).toBe(source)
  })
})

describe('codemod-is-empty imports', () => {
  it('unwraps a parenthesized receiver and parenthesizes a sequence receiver', () => {
    const result = transformIsEmpty(
      "import { isNil } from 'lodash-es'\n\nexport const a = (findItems() ?? []).length === 0\nexport const b = (first(), second()).length > 0\n",
      'sample.ts',
    )

    expect(result.count).toBe(2)

    expect(result.code).toBe(
      "import { isEmpty, isNil } from 'lodash-es'\n\nexport const a = isEmpty(findItems() ?? [])\nexport const b = !isEmpty((first(), second()))\n",
    )
  })

  it('inserts a new import in sorted order and after a directive', () => {
    const result = transformIsEmpty(
      "'use client'\n\nimport { x } from 'zod'\n\nimport { y } from '@/core/y'\n\nexport const isBlank = y.length === 0\n",
      'sample.tsx',
    )

    expect(result.count).toBe(1)

    expect(result.code).toBe(
      "'use client'\n\nimport { isEmpty } from 'lodash-es'\nimport { x } from 'zod'\n\nimport { y } from '@/core/y'\n\nexport const isBlank = isEmpty(y)\n",
    )
  })

  it('places a new import after react and sorted among other packages', () => {
    const result = transformIsEmpty(
      "import { useEffect } from 'react'\nimport { createEditor } from 'lexical'\nimport { TriangleAlert } from 'lucide-react'\n\nexport const isBlank = items.length === 0\n",
      'sample.tsx',
    )

    expect(result.count).toBe(1)

    expect(result.code).toBe(
      "import { useEffect } from 'react'\nimport { createEditor } from 'lexical'\nimport { isEmpty } from 'lodash-es'\nimport { TriangleAlert } from 'lucide-react'\n\nexport const isBlank = isEmpty(items)\n",
    )
  })

  it('fails when a local isEmpty binding would shadow the import', () => {
    expect(() => {
      transformIsEmpty(
        'export function check(items) {\n  const isEmpty = items.length === 0\n  return isEmpty\n}\n',
        'sample.ts',
      )
    }).toThrow(/isEmpty is already a local binding/)
  })

  it('keeps a ts-check comment above a new import', () => {
    const result = transformIsEmpty(
      '// @ts-check\n\n/**\n * @param {number[]} items\n */\nexport function isBlank(items) {\n  return items.length === 0\n}\n',
      'sample.mjs',
    )

    expect(result.count).toBe(1)

    expect(result.code).toBe(
      "// @ts-check\n\nimport { isEmpty } from 'lodash-es'\n\n/**\n * @param {number[]} items\n */\nexport function isBlank(items) {\n  return isEmpty(items)\n}\n",
    )
  })
})

describe('codemod-is-empty skips', () => {
  it('leaves DOM collection property checks untouched', () => {
    const source = [
      'export const a = data.files.length === 0',
      'export const b = event.dataTransfer.files.length > 0',
      'export const c = event.dataTransfer.items.length > 0',
      'export const d = video.buffered.length === 0',
      'export const e = element.classList.length === 0',
      'export const f = form.elements.length === 0',
      'export const g = select.options.length === 0',
      "export const h = document.querySelectorAll('div').length === 0",
      "export const i = document.getElementsByClassName('x').length > 0",
      '',
    ].join('\n')

    const result = transformIsEmpty(source, 'sample.ts')

    expect(result.count).toBe(0)
    expect(result.code).toBe(source)
  })

  it('leaves typed non-array checks untouched', () => {
    const source = [
      'export function check(files: FileList) { return files.length === 0 }',
      'export const a = (files as FileList).length === 0',
      'export const b = (bytes as Uint8Array).length > 0',
      'const mask: Buffer = Buffer.alloc(1)',
      'export const c = mask.length === 0',
      'function handle(a: number) {}',
      'export const d = handle.length === 0',
      'const fn = (a: number) => a',
      'export const e = fn.length > 0',
      'const count: number = 1',
      'export const f = count.length === 0',
      "const nodes: NodeList = document.querySelectorAll('div')",
      'export const g = nodes.length === 0',
      '',
    ].join('\n')

    const result = transformIsEmpty(source, 'sample.ts')

    expect(result.count).toBe(0)
    expect(result.code).toBe(source)
  })

  it('leaves JSDoc typed DOM and typed array checks untouched', () => {
    const source = [
      '/**',
      ' * @param {FileList} files',
      ' * @returns {boolean}',
      ' */',
      'export function hasFiles(files) {',
      '  return files.length > 0',
      '}',
      '',
      '/** @type {Float32Array} */',
      'const data = new Float32Array(4)',
      '',
      'export const isBlank = data.length === 0',
      '',
    ].join('\n')

    const result = transformIsEmpty(source, 'sample.mjs')

    expect(result.count).toBe(0)
    expect(result.code).toBe(source)
  })

  it('still rewrites plain array and string checks with type annotations', () => {
    const source = [
      'const items: string[] = []',
      'const names: readonly string[] = []',
      'const files: File[] = []',
      'export const a = items.length === 0',
      'export const b = names.length > 0',
      'export const c = files.length > 0',
      'export const d = props.options.length === 0',
      'export const e = result.items.length > 0',
      '',
    ].join('\n')

    const result = transformIsEmpty(source, 'sample.ts')

    expect(result.count).toBe(5)
    expect(result.code).toContain('isEmpty(items)')
    expect(result.code).toContain('!isEmpty(names)')
    expect(result.code).toContain('!isEmpty(files)')
    expect(result.code).toContain('isEmpty(props.options)')
    expect(result.code).toContain('!isEmpty(result.items)')
  })
})
