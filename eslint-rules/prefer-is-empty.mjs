import {
  isPlainArrayOrStringType,
  isSkippedCollectionReceiver,
  isSkippedFactoryChain,
  isUniqueSkippedIdentifier,
} from './is-empty-skip.mjs'

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
])
const FUNCTION_VALUE_TYPES = new Set([
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ClassExpression',
])
function isLengthMember(node) {
  return (
    node.type === 'MemberExpression' &&
    !node.computed &&
    !node.optional &&
    node.property.type === 'Identifier' &&
    node.property.name === 'length'
  )
}

function isZeroLiteral(node) {
  return node.type === 'Literal' && node.value === 0 && node.bigint === undefined
}

function hasOptionalLink(node) {
  if (!node || typeof node.type !== 'string') {
    return false
  }

  if (node.type === 'ChainExpression') {
    return true
  }

  if ((node.type === 'MemberExpression' || node.type === 'CallExpression') && node.optional) {
    return true
  }

  if (node.type === 'MemberExpression') {
    return hasOptionalLink(node.object)
  }

  if (node.type === 'CallExpression') {
    return hasOptionalLink(node.callee)
  }

  return false
}

function typeTextOf(typeAnnotation, sourceCode) {
  if (!typeAnnotation) {
    return ''
  }

  const typeNode =
    typeAnnotation.type === 'TSTypeAnnotation' ? typeAnnotation.typeAnnotation : typeAnnotation

  if (!typeNode) {
    return ''
  }

  return sourceCode.getText(typeNode)
}

function calleeFinalName(callee) {
  if (!callee) {
    return ''
  }

  if (callee.type === 'Identifier') {
    return callee.name
  }

  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier'
  ) {
    return callee.property.name
  }

  if (
    callee.type === 'MemberExpression' &&
    callee.computed &&
    callee.property.type === 'Literal' &&
    typeof callee.property.value === 'string'
  ) {
    return callee.property.value
  }

  return ''
}

function chainNamesOf(node) {
  const names = []
  let current = node

  while (current) {
    if (
      current.type === 'ParenthesizedExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'ChainExpression'
    ) {
      current = current.expression
      continue
    }

    if (
      current.type === 'TSAsExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TSSatisfiesExpression'
    ) {
      current = current.expression
      continue
    }

    if (current.type === 'MemberExpression') {
      if (!current.computed && current.property.type === 'Identifier') {
        names.unshift(current.property.name)
      } else if (
        current.computed &&
        current.property.type === 'Literal' &&
        typeof current.property.value === 'string'
      ) {
        names.unshift(current.property.value)
      }
      current = current.object
      continue
    }

    if (current.type === 'Identifier') {
      names.unshift(current.name)
      break
    }

    if (current.type === 'CallExpression') {
      const name = calleeFinalName(current.callee)
      if (name !== '') {
        names.unshift(name)
      }
      current = current.callee.type === 'MemberExpression' ? current.callee.object : null
      continue
    }

    break
  }

  return names
}

function memberInfo(node, ctx) {
  const propertyName = calleeFinalName(node)
  const chainNames = chainNamesOf(node.object)
  let hasSkippedType = false
  let current = node.object

  while (current) {
    if (current.type === 'ParenthesizedExpression' || current.type === 'TSNonNullExpression') {
      current = current.expression
      continue
    }

    if (
      current.type === 'TSAsExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TSSatisfiesExpression'
    ) {
      const annotation = typeTextOf(current.typeAnnotation, ctx.sourceCode)
      if (annotation !== '' && !isPlainArrayOrStringType(annotation, ctx.aliases)) {
        hasSkippedType = true
      }
      current = current.expression
      continue
    }

    if (current.type === 'ChainExpression' || current.optional === true) {
      hasSkippedType = true
    }

    if (current.type === 'MemberExpression') {
      current = current.object
      continue
    }

    break
  }

  return { chainNames, propertyName, calleeName: '', hasSkippedType }
}

function classifyExpression(rawNode, ctx) {
  let node = rawNode

  while (node) {
    if (node.type === 'ParenthesizedExpression' || node.type === 'TSNonNullExpression') {
      node = node.expression
      continue
    }

    if (
      node.type === 'TSAsExpression' ||
      node.type === 'TSTypeAssertion' ||
      node.type === 'TSSatisfiesExpression'
    ) {
      const annotation = typeTextOf(node.typeAnnotation, ctx.sourceCode)
      if (annotation !== '' && !isPlainArrayOrStringType(annotation, ctx.aliases)) {
        return 'skip'
      }
      node = node.expression
      continue
    }

    if (node.type === 'ChainExpression') {
      return 'skip'
    }

    break
  }

  if (!node) {
    return 'plain'
  }

  if (hasOptionalLink(node)) {
    return 'skip'
  }

  if (node.type === 'Identifier') {
    if (
      node.name === 'arguments' ||
      ctx.skippedNames.has(node.name) ||
      isUniqueSkippedIdentifier(node.name)
    ) {
      return 'skip'
    }

    if (ctx.functionNames.has(node.name)) {
      return 'function'
    }

    return 'plain'
  }

  if (FUNCTION_VALUE_TYPES.has(node.type)) {
    return 'function'
  }

  if (node.type === 'Literal') {
    return typeof node.value === 'string' ? 'plain' : 'skip'
  }

  if (node.type === 'TemplateLiteral' || node.type === 'ArrayExpression') {
    return 'plain'
  }

  if (node.type === 'ObjectExpression') {
    return 'skip'
  }

  if (node.type === 'NewExpression') {
    return calleeFinalName(node.callee) === 'Array' ? 'plain' : 'skip'
  }

  if (node.type === 'CallExpression') {
    const callee = calleeFinalName(node.callee)
    const chainNames = chainNamesOf(node.callee)

    if (
      isSkippedCollectionReceiver({
        chainNames,
        propertyName: '',
        calleeName: callee,
      })
    ) {
      return 'skip'
    }

    if (isSkippedFactoryChain(chainNames)) {
      return 'skip'
    }

    return 'plain'
  }

  if (node.type === 'MemberExpression') {
    const info = memberInfo(node, ctx)

    if (info.hasSkippedType) {
      return 'skip'
    }

    if (isSkippedCollectionReceiver(info)) {
      return 'skip'
    }

    return 'plain'
  }

  if (node.type === 'LogicalExpression') {
    if (
      classifyExpression(node.left, ctx) !== 'plain' ||
      classifyExpression(node.right, ctx) !== 'plain'
    ) {
      return 'skip'
    }

    return 'plain'
  }

  if (node.type === 'ConditionalExpression') {
    if (
      classifyExpression(node.consequent, ctx) !== 'plain' ||
      classifyExpression(node.alternate, ctx) !== 'plain'
    ) {
      return 'skip'
    }

    return 'plain'
  }

  if (node.type === 'UnaryExpression') {
    return node.operator === 'typeof' ? 'plain' : 'skip'
  }

  if (node.type === 'SequenceExpression') {
    const last = node.expressions.at(-1)

    return last ? classifyExpression(last, ctx) : 'plain'
  }

  return 'plain'
}

function collectSkipInfo(program, sourceCode) {
  const aliases = new Map()
  const declarations = []
  const params = []
  const skippedNames = new Set()
  const functionNames = new Set()

  function visit(node) {
    if (!node || typeof node.type !== 'string') {
      return
    }

    if (node.type === 'TSTypeAliasDeclaration' && node.id?.type === 'Identifier') {
      aliases.set(node.id.name, sourceCode.getText(node.typeAnnotation))
    }

    if (
      (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') &&
      node.id?.type === 'Identifier'
    ) {
      functionNames.add(node.id.name)
    }

    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier') {
      const annotation = node.id.typeAnnotation
        ? typeTextOf(node.id.typeAnnotation, sourceCode)
        : ''

      declarations.push({ name: node.id.name, annotation, init: node.init })
    }

    if (FUNCTION_TYPES.has(node.type)) {
      for (const param of node.params ?? []) {
        const target = param.type === 'AssignmentPattern' ? param.left : param

        if (target?.type === 'Identifier' && target.typeAnnotation) {
          params.push({
            name: target.name,
            annotation: typeTextOf(target.typeAnnotation, sourceCode),
          })
        }
      }
    }

    for (const key of Object.keys(node)) {
      if (key === 'parent') {
        continue
      }

      const value = node[key]

      if (Array.isArray(value)) {
        for (const child of value) {
          if (child && typeof child.type === 'string') {
            visit(child)
          }
        }
      } else if (value && typeof value.type === 'string') {
        visit(value)
      }
    }
  }

  visit(program)

  for (const param of params) {
    if (param.annotation !== '' && !isPlainArrayOrStringType(param.annotation, aliases)) {
      skippedNames.add(param.name)
    }
  }

  const pending = []

  for (const declaration of declarations) {
    if (declaration.annotation !== '') {
      if (!isPlainArrayOrStringType(declaration.annotation, aliases)) {
        skippedNames.add(declaration.name)
      }
      continue
    }

    pending.push(declaration)
  }

  const ctx = { skippedNames, functionNames, aliases, sourceCode }

  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false

    for (const declaration of pending) {
      if (
        skippedNames.has(declaration.name) ||
        functionNames.has(declaration.name) ||
        !declaration.init
      ) {
        continue
      }

      const kind = classifyExpression(declaration.init, ctx)

      if (kind === 'skip') {
        skippedNames.add(declaration.name)
        changed = true
      } else if (kind === 'function') {
        functionNames.add(declaration.name)
        changed = true
      }
    }

    if (!changed) {
      break
    }
  }

  return {
    skippedNames,
    functionNames,
    aliases,
    sourceCode,
  }
}

const preferIsEmpty = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      useIsEmpty: 'Use isEmpty({{receiver}}) instead of {{receiver}}.length === 0.',
      useNotEmpty: 'Use !isEmpty({{receiver}}) instead of {{receiver}}.length {{operator}} 0.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode
    const skipInfo = collectSkipInfo(sourceCode.ast, sourceCode)

    return {
      BinaryExpression(node) {
        const operator = node.operator
        if (operator !== '===' && operator !== '!==' && operator !== '>') {
          return
        }

        if (!isLengthMember(node.left) || !isZeroLiteral(node.right)) {
          return
        }

        if (hasOptionalLink(node.left)) {
          return
        }

        if (classifyExpression(node.left.object, skipInfo) !== 'plain') {
          return
        }

        const receiver = sourceCode.getText(node.left.object)

        if (operator === '===') {
          context.report({ node, messageId: 'useIsEmpty', data: { receiver } })
          return
        }

        context.report({
          node,
          messageId: 'useNotEmpty',
          data: { receiver, operator },
        })
      },
    }
  },
}

export default preferIsEmpty
