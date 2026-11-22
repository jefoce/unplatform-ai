import type { Rule } from 'eslint'

import rule from '../eslint-rules/no-dashed-borders.mjs'
import { tester } from './eslint-rule-tester'

tester.run('no-dashed-borders', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'allows a solid border',
      code: 'const tile = <div className="rounded-lg border border-line glass-control" />',
    },
    {
      name: 'allows a conditional class without a dash style',
      code: "const tile = <div className={cn('rounded-lg', isOn && 'bg-hover')} />",
    },
    {
      name: 'ignores a dashed class outside a className attribute',
      code: "const TEMPLATE = 'border border-dashed'",
    },
    {
      name: 'allows a template literal without a dash style',
      code: 'const tile = <div className={`rounded-lg ${size}`} />',
    },
  ],
  invalid: [
    {
      name: 'rejects a dashed border class',
      code: 'const tile = <div className="border border-dashed border-divider" />',
      errors: [{ messageId: 'dashed' }],
    },
    {
      name: 'rejects a dotted border inside cn',
      code: "const tile = <div className={cn('rounded-lg', 'border-dotted')} />",
      errors: [{ messageId: 'dashed' }],
    },
    {
      name: 'rejects a dashed outline in a template literal',
      code: 'const tile = <div className={`rounded-xl outline-1 outline-dashed`} />',
      errors: [{ messageId: 'dashed' }],
    },
    {
      name: 'rejects a dashed class inside a template expression',
      code: "const tile = <div className={`border ${isOn ? 'border-dashed' : ''}`} />",
      errors: [{ messageId: 'dashed' }],
    },
  ],
})
