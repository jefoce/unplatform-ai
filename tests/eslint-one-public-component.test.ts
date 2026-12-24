import { type Rule, RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, it } from 'vitest'

import rule from '../eslint-rules/one-public-component.mjs'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  },
})

const PARENT = 'export function Row() { return <Badge /> }'

tester.run('one-public-component', rule as Rule.RuleModule, {
  valid: [
    {
      name: 'one component with hooks',
      code: 'export function Row() { useRow(); return <div /> }',
    },
    {
      name: 'a private helper with one parent',
      code: `function Badge() { return <b /> }\n${PARENT}`,
    },
    {
      name: 'plain functions and constants',
      code: `const LIMIT = 1\nfunction label() {}\n${PARENT}`,
    },
  ],
  invalid: [
    {
      name: 'two public components',
      code: 'export function Row() { return <b /> }\nexport function Cell() { return <b /> }',
      errors: [{ messageId: 'public' }],
    },
    {
      name: 'a private component with state',
      code: `function Badge() { useState(0); return <b /> }\n${PARENT}`,
      errors: [{ messageId: 'hook' }],
    },
    {
      name: 'a private component used by two components',
      code: `const Badge = () => { return <b /> }\nfunction Cell() { return <Badge /> }\n${PARENT}`,
      errors: [{ messageId: 'reuse' }],
    },
  ],
})
