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
  ],
  invalid: [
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
