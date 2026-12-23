import type { Rule } from 'eslint'

import rule from '../eslint-rules/prefer-is-empty.mjs'
import { tester } from './eslint-rule-tester'

tester.run('prefer-is-empty', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'allows a named length threshold',
      code: 'const ok = items.length > 1',
    },
    {
      name: 'allows a count comparison',
      code: 'const ok = items.length === 4',
    },
    {
      name: 'allows a non-zero inequality',
      code: 'const ok = items.length !== 4',
    },
    {
      name: 'allows a bare scalar zero check',
      code: 'const ok = length === 0',
    },
    {
      name: 'allows a bare scalar positive check',
      code: 'const ok = length > 0',
    },
    {
      name: 'allows an optional length chain',
      code: 'const ok = items?.length === 0',
    },
    {
      name: 'allows a computed length key',
      code: "const ok = items['length'] === 0",
    },
    {
      name: 'allows a sum of lengths compared to zero',
      code: 'const ok = first.length + second.length > 0',
    },
    {
      name: 'allows an unrelated member comparison',
      code: 'const ok = items.size === 0',
    },
    {
      name: 'allows a FileList property check',
      code: 'const ok = data.files.length === 0',
    },
    {
      name: 'allows a DataTransfer files check',
      code: 'const ok = event.dataTransfer.files.length > 0',
    },
    {
      name: 'allows a DataTransferItemList check',
      code: 'const ok = event.dataTransfer.items.length > 0',
    },
    {
      name: 'allows a TimeRanges check',
      code: 'const ok = video.buffered.length === 0',
    },
    {
      name: 'allows a DOMTokenList check',
      code: 'const ok = element.classList.length === 0',
    },
    {
      name: 'allows an HTMLCollection property check',
      code: 'const ok = form.elements.length === 0',
    },
    {
      name: 'allows a NodeList query check',
      code: "const ok = document.querySelectorAll('div').length === 0",
    },
    {
      name: 'allows an HTMLCollection query check',
      code: "const ok = document.getElementsByClassName('x').length > 0",
    },
    {
      name: 'allows an annotated FileList check',
      code: 'function f(files: FileList) { return files.length === 0 }',
    },
    {
      name: 'allows an annotated NodeList check',
      code: 'function f(nodes: NodeList) { return nodes.length === 0 }',
    },
    {
      name: 'allows an annotated HTMLCollection check',
      code: 'function f(nodes: HTMLCollection) { return nodes.length > 0 }',
    },
    {
      name: 'allows an annotated typed array check',
      code: 'function f(bytes: Uint8Array) { return bytes.length === 0 }',
    },
    {
      name: 'allows an annotated Buffer check',
      code: 'function f(mask: Buffer) { return mask.length === 0 }',
    },
    {
      name: 'allows an annotated FormData check',
      code: 'function f(form: FormData) { return form.length === 0 }',
    },
    {
      name: 'allows a cast DOM collection check',
      code: 'const ok = (files as FileList).length === 0',
    },
    {
      name: 'allows a function declaration arity check',
      code: 'function handle(a: number) {} const ok = handle.length === 0',
    },
    {
      name: 'allows an arrow function arity check',
      code: 'const fn = (a: number) => a\nconst ok = fn.length > 0',
    },
    {
      name: 'allows an annotated function arity check',
      code: 'function f(cb: () => void) { return cb.length === 0 }',
    },
    {
      name: 'allows an annotated number check',
      code: 'function f(count: number) { return count.length === 0 }',
    },
    {
      name: 'allows a numeric literal check',
      code: 'const ok = (5).length === 0',
    },
    {
      name: 'allows an inferred collection binding',
      code: 'const files = data.files\nconst ok = files.length === 0',
    },
  ],
  invalid: [
    {
      name: 'flags an annotated string array',
      code: 'function f(items: string[]) { return items.length === 0 }',
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags an annotated readonly string array',
      code: 'const names: readonly string[] = []\nconst ok = names.length > 0',
      errors: [{ messageId: 'useNotEmpty' }],
    },
    {
      name: 'flags an annotated File array',
      code: 'const files: File[] = []\nconst ok = files.length > 0',
      errors: [{ messageId: 'useNotEmpty' }],
    },
    {
      name: 'flags an annotated string',
      code: 'function f(label: string) { return label.length === 0 }',
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags an ordinary items property',
      code: 'const ok = result.items.length === 0',
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags an ordinary options property',
      code: 'const ok = props.options.length > 0',
      errors: [{ messageId: 'useNotEmpty' }],
    },
    {
      name: 'flags a string literal length',
      code: "const ok = 'abc'.length === 0",
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags an empty check',
      code: 'if (items.length === 0) {}',
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags a not-empty inequality',
      code: 'if (items.length !== 0) {}',
      errors: [{ messageId: 'useNotEmpty' }],
    },
    {
      name: 'flags a positive length check',
      code: 'if (items.length > 0) {}',
      errors: [{ messageId: 'useNotEmpty' }],
    },
    {
      name: 'flags a nested member receiver',
      code: 'if (record.outputIds.length === 0) {}',
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags a call receiver',
      code: 'if (idsOf(record).length > 0) {}',
      errors: [{ messageId: 'useNotEmpty' }],
    },
    {
      name: 'flags a parenthesized comparison',
      code: 'const ok = (items.length === 0)',
      errors: [{ messageId: 'useIsEmpty' }],
    },
    {
      name: 'flags both checks in one condition',
      code: 'const ok = a.length === 0 || b.length > 0',
      errors: [{ messageId: 'useIsEmpty' }, { messageId: 'useNotEmpty' }],
    },
  ],
})
